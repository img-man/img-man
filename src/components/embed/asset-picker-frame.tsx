// SPDX-License-Identifier: Apache-2.0
'use client';

/**
 * The picker inside the iframe: a library of one folder and an upload tab.
 * It talks to the host page only at the origin the token was issued for.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Folder, ImageIcon, Loader2, Search, Upload, X } from 'lucide-react';
import type { PickerAsset } from '@/lib/picker-assets';

interface Listing {
  origin: string;
  canUpload: boolean;
  breadcrumbs: { id: string; name: string }[];
  folders: { id: string; name: string }[];
  assets: PickerAsset[];
  pages: number;
}

interface Uploading {
  key: string;
  name: string;
  percent: number;
  error?: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

/** XHR, because fetch cannot report upload progress. */
function send(
  token: string,
  folderId: string,
  file: File,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<PickerAsset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/picker/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error('The upload was interrupted'));
    xhr.onload = () => {
      let data: { asset?: PickerAsset; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // An error page from a proxy is not JSON.
      }
      if (xhr.status === 201 && data.asset) resolve(data.asset);
      else reject(new Error(data.error ?? `The upload failed (${xhr.status})`));
    };
    const cancelled = () => reject(new DOMException('Cancelled', 'AbortError'));
    if (signal.aborted) return cancelled();
    signal.addEventListener('abort', () => xhr.abort());
    xhr.onabort = cancelled;
    const form = new FormData();
    form.set('folderId', folderId);
    form.set('file', file);
    xhr.send(form);
  });
}

export function AssetPickerFrame({ token, max }: { token: string; max: number }) {
  const [tab, setTab] = useState<'library' | 'upload'>('library');
  const [folderId, setFolderId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<PickerAsset[]>([]);
  const [uploads, setUploads] = useState<Uploading[]>([]);
  const [dragging, setDragging] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  /** The request whose answer is on screen. */
  const [shown, setShown] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const cancels = useRef(new Map<string, AbortController>());
  const origin = listing?.origin;

  const tell = useCallback(
    (type: string, payload?: unknown) => {
      if (origin && window.parent !== window) window.parent.postMessage({ type, payload }, origin);
    },
    [origin],
  );

  useEffect(() => {
    tell('imageman:ready');
  }, [tell]);

  useEffect(() => {
    let stale = false;
    const load = async () => {
      const params = new URLSearchParams({ folderId, q: query, page: String(page) });
      const request = `${params} ${version}`;
      try {
        const res = await fetch(`/api/picker/assets?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Could not load your images');
        if (!stale) {
          setListing(data);
          setError('');
        }
      } catch (err) {
        if (!stale) setError(err instanceof Error ? err.message : 'Could not load your images');
      } finally {
        if (!stale) setShown(request);
      }
    };
    // Waits a moment so that typing does not send a request per letter.
    const timer = setTimeout(load, query ? 250 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [token, folderId, query, page, version]);

  const retry = () => setVersion((v) => v + 1);

  const open = (id: string) => {
    setFolderId(id);
    setPage(1);
    setQuery('');
  };

  const add = (now: PickerAsset[], asset: PickerAsset) => {
    if (max === 1) return [asset];
    return now.length < max ? [...now, asset] : now;
  };

  const toggle = (asset: PickerAsset) => {
    setNotice('');
    setSelected((now) =>
      now.some((a) => a.id === asset.id) ? now.filter((a) => a.id !== asset.id) : add(now, asset),
    );
  };

  const upload = async (files: File[]) => {
    const target = listing?.breadcrumbs.at(-1)?.id;
    if (!target || !files.length) return;
    let failed = false;
    let room = max - selected.length;
    setNotice('');
    const queue = (max === 1 ? files.slice(0, 1) : files).map((file, i) => ({
      file,
      key: `${Date.now()}-${i}-${file.name}`,
    }));
    setUploads((list) => [...list, ...queue.map(({ key, file }) => ({ key, name: file.name, percent: 0 }))]);
    for (const { key } of queue) cancels.current.set(key, new AbortController());
    for (const { key, file } of queue) {
      const signal = cancels.current.get(key)!.signal;
      if (signal.aborted) continue;
      const patch = (change: Partial<Uploading>) =>
        setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));
      try {
        const asset = await send(token, target, file, (percent) => patch({ percent }), signal);
        setSelected((now) => add(now, asset));
        if (max > 1 && room-- <= 0) setNotice(`Uploaded but not selected: you can use up to ${max}.`);
        setUploads((list) => list.filter((u) => u.key !== key));
        tell('imageman:upload-complete', asset);
      } catch (err) {
        if (signal.aborted) continue;
        failed = true;
        patch({ error: err instanceof Error ? err.message : 'The upload failed' });
      }
    }
    setPage(1);
    setQuery('');
    setVersion((v) => v + 1);
    // Back to the library to see what was added, unless something needs reading.
    if (!failed) setTab('library');
  };

  const confirm = () =>
    tell(
      'imageman:assets-confirmed',
      selected.map(({ id, url, name, mimeType, width, height }) => ({ id, url, name, mimeType, width, height })),
    );

  if (error && !listing) {
    return (
      <main className="flex h-screen items-center justify-center bg-dash-bg p-6 text-center">
        <p role="alert" className="max-w-sm text-sm text-dash-text">
          {error}.{' '}
          {error.includes('expired') ? (
            'Close this window and open it again.'
          ) : (
            <button type="button" onClick={retry} className="min-h-10 px-1 font-semibold underline">
              Try again
            </button>
          )}
        </p>
      </main>
    );
  }

  const here = listing?.breadcrumbs.at(-1)?.name;
  const folders = query ? [] : (listing?.folders ?? []);
  const empty = listing && !folders.length && !listing.assets.length;
  const count = selected.length;
  const pending = shown !== `${new URLSearchParams({ folderId, q: query, page: String(page) })} ${version}`;
  const full = max > 1 && count >= max;
  const busy = uploads.filter((u) => !u.error).length;
  const canDrop = !!listing?.canUpload;

  return (
    <main
      className="relative flex h-screen flex-col bg-dash-bg text-dash-text"
      // Anywhere in the window, or the browser would open the file instead.
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(canDrop);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (canDrop) upload(Array.from(e.dataTransfer.files));
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-dash-bg/90 text-base font-semibold">
          Drop to upload to {here}
        </div>
      )}
      <header className="flex flex-wrap items-center gap-3 border-b border-dash-border px-4 py-3">
        <h1 className="text-base font-semibold">
          {max === 1 ? 'Choose an image' : `Choose up to ${max} images`}
        </h1>
        <div role="group" aria-label="View" className="flex gap-1">
          {(['library', 'upload'] as const)
            .filter((t) => t === 'library' || listing?.canUpload)
            .map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={`min-h-10 rounded-lg px-4 text-sm font-medium ${
                  tab === t
                    ? 'border border-primary bg-dash-surface text-dash-text'
                    : 'border border-transparent text-dash-text hover:bg-dash-surface'
                }`}
              >
                {t === 'library' ? 'Library' : 'Upload'}
              </button>
            ))}
        </div>
        {tab === 'library' && (
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dash-text2" />
            <input
              type="search"
              aria-label="Search this folder"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search this folder"
              className="min-h-10 w-full rounded-lg border border-dash-border bg-dash-surface pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary"
            />
          </label>
        )}
      </header>

      <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 px-4 pt-3 text-sm">
        {listing?.breadcrumbs.map((crumb, i) => (
          <span key={crumb.id} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-dash-text2" />}
            {i === listing.breadcrumbs.length - 1 ? (
              <span aria-current="page" className="py-2 font-semibold">
                {crumb.name}
              </span>
            ) : (
              <button type="button" onClick={() => open(crumb.id)} className="min-h-10 px-1 text-dash-text2 underline">
                {crumb.name}
              </button>
            )}
          </span>
        ))}
      </nav>

      <div
        aria-busy={pending}
        className={`min-h-0 flex-1 overflow-y-auto p-4 ${pending && listing ? 'opacity-60' : ''}`}
      >
        {error && (
          <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-400">
            {error}.{' '}
            {error.includes('expired') ? (
              'Close this window and open it again.'
            ) : (
              <button type="button" onClick={retry} className="min-h-10 px-1 font-semibold underline">
                Try again
              </button>
            )}
          </p>
        )}

        {uploads.length > 0 && (
          <ul aria-live="polite" className="mb-4 space-y-2">
            {uploads.map((u) => (
              <li key={u.key} className="rounded-lg border border-dash-border bg-dash-surface px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 flex-1 truncate">{u.name}</span>
                  {!u.error && (
                    <span className="text-dash-text2">
                      {u.percent === 0 ? 'Waiting' : u.percent < 100 ? `${u.percent}%` : 'Saving…'}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={u.error ? `Dismiss ${u.name}` : `Cancel ${u.name}`}
                    onClick={() => {
                      cancels.current.get(u.key)?.abort();
                      setUploads((list) => list.filter((x) => x.key !== u.key));
                    }}
                    className="flex h-10 w-10 shrink-0 items-center justify-center"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {u.error ? (
                  <p className="text-xs text-red-700 dark:text-red-400">{u.error}</p>
                ) : (
                  <progress value={u.percent} max={100} aria-label={u.name} className="mt-1 h-1.5 w-full" />
                )}
              </li>
            ))}
          </ul>
        )}

        {!listing ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin" aria-label="Loading" />
        ) : tab === 'upload' ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-dash-border p-8 text-center">
            <Upload className="h-8 w-8 text-dash-text2" />
            <p className="text-base font-semibold">Drag images to {here}</p>
            <p className="text-sm text-dash-text2">JPEG, PNG, WebP, GIF or AVIF, up to 25 MB each.</p>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="min-h-10 rounded-lg border border-dash-border bg-dash-surface px-4 text-sm font-medium hover:border-primary"
            >
              Choose files
            </button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple={max > 1}
              hidden
              onChange={(e) => {
                upload(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <>
            {folders.length > 0 && (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                {folders.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => open(f.id)}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-dash-border bg-dash-surface px-3 text-left text-sm hover:border-primary"
                    >
                      <Folder className="h-4 w-4 shrink-0 text-dash-text2" />
                      <span className="truncate">{f.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {listing.assets.map((asset) => {
                const on = selected.some((a) => a.id === asset.id);
                return (
                  <li key={asset.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-disabled={full && !on}
                      onClick={() => toggle(asset)}
                      className={`relative block w-full overflow-hidden rounded-lg border-2 bg-dash-surface text-left ${
                        on
                          ? 'border-primary'
                          : full
                            ? 'border-dash-border [&_img]:opacity-40'
                            : 'border-dash-border hover:border-dash-text2'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={asset.thumbnail ?? `${new URL(asset.url).pathname}?w=320`}
                        alt=""
                        loading="lazy"
                        className="aspect-square w-full bg-dash-bg object-contain"
                      />
                      {on && (
                        <span className="absolute right-2 top-2 rounded-full bg-[var(--im-primary-hover)] p-1 text-[var(--im-primary-fg)]">
                          <Check className="h-4 w-4" />
                        </span>
                      )}
                      <span className="block truncate px-2 pt-2 text-xs">{asset.name}</span>
                      <span className="block px-2 pb-2 text-xs text-dash-text2">
                        {asset.width && asset.height ? `${asset.width} × ${asset.height}` : '\u00a0'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {empty && (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <ImageIcon className="h-8 w-8 text-dash-text2" />
                <p className="text-sm">{query ? `No images match “${query}”.` : `No images in ${here} yet.`}</p>
                {!query && listing.canUpload && (
                  <button
                    type="button"
                    onClick={() => setTab('upload')}
                    className="min-h-10 rounded-lg border border-dash-border bg-dash-surface px-4 text-sm font-medium hover:border-primary"
                  >
                    Upload images
                  </button>
                )}
              </div>
            )}
            {listing.pages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3 text-sm">
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-10 px-3 disabled:opacity-40">
                  Previous
                </button>
                <span>
                  Page {page} of {listing.pages}
                </span>
                <button type="button" disabled={page >= listing.pages} onClick={() => setPage(page + 1)} className="min-h-10 px-3 disabled:opacity-40">
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-dash-border px-4 py-3">
        <div className="flex min-w-0 flex-col-reverse gap-2 max-sm:w-full sm:flex-row sm:items-center sm:gap-3">
          {count > 0 && (
            <ul aria-label="Selected images" className="flex min-w-0 gap-2 overflow-x-auto">
              {selected.map((asset) => (
                <li key={asset.id} className="shrink-0">
                  <button
                    type="button"
                    aria-label={`Remove ${asset.name}`}
                    title={`Remove ${asset.name}`}
                    onClick={() => toggle(asset)}
                    className="relative block h-10 w-10 overflow-hidden rounded-md border border-dash-border hover:border-primary"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={asset.thumbnail ?? `${new URL(asset.url).pathname}?w=80`}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-0 top-0 rounded-bl-md bg-dash-bg p-0.5">
                      <X className="h-3 w-3" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p aria-live="polite" className="order-first text-sm text-dash-text sm:order-none">
            {busy > 0
              ? `Uploading ${busy} ${busy === 1 ? 'image' : 'images'}…`
              : notice ||
                (count === 0
                  ? 'None selected'
                  : max === 1
                    ? selected[0].name
                    : full
                      ? `${count} of ${max}. Remove one to choose another.`
                      : `${count} of ${max} selected`)}
          </p>
        </div>
        <button
          type="button"
          disabled={!count || busy > 0}
          onClick={confirm}
          className="ml-auto min-h-10 shrink-0 rounded-lg bg-[var(--im-primary-hover)] px-5 text-sm font-semibold text-[var(--im-primary-fg)] hover:brightness-110 disabled:opacity-50"
        >
          {count > 1 ? `Use ${count} images` : 'Use image'}
        </button>
      </footer>
    </main>
  );
}
