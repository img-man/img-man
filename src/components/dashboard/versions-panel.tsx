// SPDX-License-Identifier: Apache-2.0
'use client';

/** Replace an asset's file and switch between its versions. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { History, Upload } from 'lucide-react';

interface Version {
  number: number;
  current: boolean;
  thumbnail: string | null;
  sizeBytes?: number;
  createdAt: string;
  author: string | null;
  note: string | null;
}

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

const post = (url: string, body: unknown = {}) =>
  call(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const size = (bytes = 0) =>
  bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function VersionsPanel({
  assetId,
  mimeType,
  canDelete,
  onChanged,
}: {
  assetId: string;
  mimeType: string;
  canDelete: boolean;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/assets/${assetId}`;

  const load = useCallback(async () => {
    try {
      setVersions((await call(`${base}/versions`)).versions);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [base]);

  useEffect(() => {
    if (!open) return;
    let ignore = false;
    call(`${base}/versions`)
      .then((data) => !ignore && setVersions(data.versions))
      .catch((err: Error) => !ignore && setError(err.message));
    return () => {
      ignore = true;
    };
  }, [open, base]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    setError('');
    try {
      await action();
      await load();
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const replace = (file: File) =>
    run('Replacing…', async () => {
      const { uploadUrl } = await post(`${base}/replace`, {
        fileName: file.name,
        contentType: file.type,
      });
      const put = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!put.ok) throw new Error('Upload to storage failed');
      await post(`${base}/replace/confirm`);
    });

  const action =
    'rounded-md border border-dash-border px-2 py-1 text-xs font-medium text-dash-text transition hover:border-dash-border-hover disabled:opacity-50';

  return (
    <div className="mt-5">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={!!busy}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-dash-border px-3 py-2 text-xs font-medium text-dash-text transition hover:bg-dash-surface-hover disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" />
          {busy || 'Replace file'}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-dash-border px-3 py-2 text-xs font-medium text-dash-text2 transition hover:bg-dash-surface-hover"
        >
          <History className="h-3.5 w-3.5" />
          Versions
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept={mimeType.startsWith('image/') ? 'image/*' : mimeType}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void replace(file);
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {open && (
        <div className="mt-2 space-y-2">
          {versions.length === 0 && (
            <p className="text-xs text-dash-text2">This file has not been replaced yet.</p>
          )}
          {versions.map((v) => (
            <div
              key={v.number}
              className="flex items-center gap-2 rounded-lg border border-dash-border p-2"
            >
              {v.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.thumbnail} alt="" className="h-10 w-10 rounded object-cover" />
              ) : (
                <div className="h-10 w-10 rounded bg-dash-muted" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-dash-text">
                  Version {v.number}
                  {v.current && ' · current'}
                </p>
                <p className="truncate text-xs text-dash-text2">
                  {[size(v.sizeBytes), new Date(v.createdAt).toLocaleDateString(), v.author, v.note]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {!v.current && (
                <button
                  type="button"
                  className={action}
                  disabled={!!busy}
                  onClick={() => run('Switching…', () => post(`${base}/versions/${v.number}`))}
                >
                  Make current
                </button>
              )}
              {!v.current && canDelete && (
                <button
                  type="button"
                  className={action}
                  disabled={!!busy}
                  onClick={() => {
                    if (!window.confirm(`Delete version ${v.number}? This cannot be undone.`)) return;
                    void run('Deleting…', () =>
                      call(`${base}/versions/${v.number}`, { method: 'DELETE' }),
                    );
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
          <p className="text-xs text-dash-text2">
            Sites that cached the old image can show it for up to an hour, or longer for links
            cached before this update.
          </p>
        </div>
      )}
    </div>
  );
}
