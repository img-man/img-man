// SPDX-License-Identifier: Apache-2.0
/**
 * API Playground — Endpoint definitions and mock response data.
 *
 * Each endpoint group maps to a public API (v1) resource.
 * Mock responses simulate realistic payloads for demo / sandbox use.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface EndpointParam {
 name: string;
 in: 'query' | 'path' | 'header' | 'body';
 type: 'string' | 'number' | 'boolean' | 'object';
 required: boolean;
 description: string;
 default?: string;
 example?: string;
}

export interface EndpointDef {
 id: string;
 method: HttpMethod;
 path: string;
 summary: string;
 description: string;
 params: EndpointParam[];
 sampleBody?: Record<string, unknown>;
 mockResponse: {
 status: number;
 body: Record<string, unknown>;
 headers?: Record<string, string>;
 };
 /** Required API key permission for live mode */
 permission: string;
}

export interface EndpointGroup {
 name: string;
 icon: string; // emoji for simplicity
 description: string;
 endpoints: EndpointDef[];
}

// ─── Mock Data Helpers ──────────────────────────────────────────────────────

const MOCK_ASSET = {
 _id: '6650f1a2b3c4d5e6f7890123',
 filename: 'hero-banner.jpg',
 originalName: 'hero-banner.jpg',
 mimeType: 'image/jpeg',
 size: 245760,
 width: 1920,
 height: 1080,
 format: 'jpeg',
 folder: '6650f1a2b3c4d5e6f7890100',
 tags: ['hero', 'banner', 'homepage'],
 aiTags: ['landscape', 'sky', 'mountain'],
 dominantColors: ['#2563eb', '#f8fafc', '#0f172a'],
 url: 'https://cdn.example.com/ws_abc/hero-banner.jpg',
 cdnUrl: 'https://cdn.example.com/ws_abc/hero-banner.jpg?t=1720000000',
 createdAt: '2024-12-15T10:30:00.000Z',
 updatedAt: '2024-12-15T10:30:00.000Z',
};

const MOCK_FOLDER = {
 _id: '6650f1a2b3c4d5e6f7890100',
 name: 'Marketing',
 slug: 'marketing',
 parent: null,
 path: '/Marketing',
 assetCount: 42,
 createdAt: '2024-12-01T08:00:00.000Z',
 updatedAt: '2024-12-10T14:00:00.000Z',
};

const MOCK_JOB = {
 _id: '6650f1a2b3c4d5e6f7890200',
 type: 'auto-tag',
 status: 'completed',
 assetId: '6650f1a2b3c4d5e6f7890123',
 result: { tags: ['landscape', 'sky', 'mountain', 'nature', 'scenic'] },
 createdAt: '2024-12-15T10:31:00.000Z',
 completedAt: '2024-12-15T10:31:05.000Z',
};

const MOCK_SHARE_LINK = {
 _id: '6650f1a2b3c4d5e6f7890400',
 token: 'share_abc123def456',
 targetType: 'folder',
 targetId: '6650f1a2b3c4d5e6f7890100',
 targetName: 'Marketing',
 permission: 'view',
 expiresAt: '2025-03-15T00:00:00.000Z',
 hasPassword: false,
 accessCount: 12,
 maxDownloads: null,
 isActive: true,
 createdAt: '2024-12-10T12:00:00.000Z',
};

// ─── Endpoint Groups ────────────────────────────────────────────────────────

export const ENDPOINT_GROUPS: EndpointGroup[] = [
 // ── Assets ─────────────────────────────────────────────
 {
 name: 'Assets',
 icon: '🖼️',
 description: 'Upload, retrieve, update, and delete image assets.',
 endpoints: [
 {
 id: 'list-assets',
 method: 'GET',
 path: '/api/v1/assets',
 summary: 'List assets',
 description:
 'Retrieve a paginated list of assets. Supports filtering by folder, mime type, full-text search, and sorting.',
 params: [
 {
 name: 'page',
 in: 'query',
 type: 'number',
 required: false,
 description: 'Page number (1-based)',
 default: '1',
 example: '1',
 },
 {
 name: 'limit',
 in: 'query',
 type: 'number',
 required: false,
 description: 'Items per page (max 100)',
 default: '20',
 example: '20',
 },
 {
 name: 'folderId',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Filter by folder ID',
 example: '6650f1a2b3c4d5e6f7890100',
 },
 {
 name: 'q',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Full-text search query',
 example: 'hero banner',
 },
 {
 name: 'mimeType',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Prefix filter such as image/ or image/png',
 example: 'image/',
 },
 {
 name: 'sort',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Sort field (createdAt, name, sizeBytes, updatedAt)',
 default: 'createdAt',
 example: 'createdAt',
 },
 {
 name: 'sortDir',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Sort direction (asc or desc)',
 default: 'desc',
 example: 'desc',
 },
  { name: 'includeSubfolders', in: 'query', type: 'boolean', required: false, description: 'With folderId, also list assets in every folder below it' },
 ],
 permission: 'read',
 mockResponse: {
 status: 200,
 body: {
 assets: [
 MOCK_ASSET,
 {
 ...MOCK_ASSET,
 _id: '6650f1a2b3c4d5e6f7890124',
 filename: 'logo-dark.png',
 originalName: 'logo-dark.png',
 mimeType: 'image/png',
 size: 34560,
 width: 512,
 height: 512,
 format: 'png',
 tags: ['logo', 'brand'],
 aiTags: ['graphic', 'logo', 'icon'],
 },
 ],
 total: 42,
 page: 1,
 limit: 20,
 totalPages: 3,
 },
 },
 },
 {
 id: 'asset-transform-url',
 method: 'GET',
 path: '/api/v1/assets/:id/transform',
 summary: 'Get transform URL',
 description:
 'Build a transform URL for an asset using the authenticated helper endpoint.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Asset ID',
 example: '6650f1a2b3c4d5e6f7890123',
 },
 {
 name: 'transforms',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Transform string such as w-400,h-400,q-80,f-webp',
 example: 'w-400,h-400,q-80,f-webp',
 },
 ],
 permission: 'transform',
 mockResponse: {
 status: 200,
 body: {
 url: 'https://example.com/api/transform/acme/w-400,h-400,q-80,f-webp/uploads/acme/hero-banner.jpg',
 assetId: '6650f1a2b3c4d5e6f7890123',
 transforms: 'w-400,h-400,q-80,f-webp',
 },
 },
 },
 {
 id: 'get-asset',
 method: 'GET',
 path: '/api/v1/assets/:id',
 summary: 'Get asset by ID',
 description: 'Retrieve full metadata for a single asset.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Asset ID',
 example: '6650f1a2b3c4d5e6f7890123',
 },
 ],
 permission: 'read',
 mockResponse: { status: 200, body: { asset: MOCK_ASSET } },
 },
 {
 id: 'upload-url',
 method: 'POST',
 path: '/api/v1/assets',
 summary: 'Upload asset from URL',
 description:
 'Ingest an image from a public URL. Add folderId to place it in a folder.',
 params: [],
 sampleBody: { name: 'photo.jpg', url: 'https://images.unsplash.com/photo-example.jpg', tags: ['imported'] },
 permission: 'write',
 mockResponse: {
 status: 201,
 body: {
 asset: {
 ...MOCK_ASSET,
 _id: '6650f1a2b3c4d5e6f789ffff',
 filename: 'photo-example.jpg',
 tags: ['imported', 'unsplash'],
 },
 },
 },
 },
 {
 id: 'update-asset',
 method: 'PATCH',
 path: '/api/v1/assets/:id',
 summary: 'Update asset metadata',
 description:
 'Update the name or tags, or move the asset by sending folderId.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Asset ID',
 example: '6650f1a2b3c4d5e6f7890123',
 },
 ],
 sampleBody: { name: 'hero-banner.jpg', tags: ['hero', 'banner', 'featured'] },
 permission: 'write',
 mockResponse: {
 status: 200,
 body: {
 asset: {
 ...MOCK_ASSET,
 tags: ['hero', 'banner', 'homepage', 'featured'],
 },
 },
 },
 },
    {
      id: 'replace-asset',
      method: 'POST',
      path: '/api/v1/assets/:id/replace',
      summary: 'Replace file: get upload URL',
      description:
        'Step 1 of replacing a file while keeping the asset ID. PUT the new file to uploadUrl, then call confirm.',
      params: [
        { name: 'id', in: 'path', type: 'string', required: true, description: 'Asset ID', example: '6650f1a2b3c4d5e6f7890123' },
      ],
      sampleBody: { fileName: 'hero-banner-v2.jpg', contentType: 'image/jpeg', sizeBytes: 245760 },
      permission: 'write',
      mockResponse: { status: 200, body: { uploadUrl: 'https://storage.example.com/upload?signature=abc123' } },
    },
    {
      id: 'replace-confirm',
      method: 'POST',
      path: '/api/v1/assets/:id/replace/confirm',
      summary: 'Replace file: confirm',
      description:
        'Step 2, after the PUT. The upload becomes a new version and is made current.',
      params: [
        { name: 'id', in: 'path', type: 'string', required: true, description: 'Asset ID', example: '6650f1a2b3c4d5e6f7890123' },
      ],
      sampleBody: { note: 'Updated banner' },
      permission: 'write',
      mockResponse: { status: 200, body: { version: 2 } },
    },
    {
      id: 'list-versions',
      method: 'GET',
      path: '/api/v1/assets/:id/versions',
      summary: 'List versions',
      description:
        'Versions of the asset, newest first. Empty until the file has been replaced once.',
      params: [
        { name: 'id', in: 'path', type: 'string', required: true, description: 'Asset ID', example: '6650f1a2b3c4d5e6f7890123' },
      ],
      permission: 'read',
      mockResponse: { status: 200, body: { current: 2, versions: [{ number: 2, current: true }, { number: 1, current: false }] } },
    },
    {
      id: 'promote-version',
      method: 'POST',
      path: '/api/v1/assets/:id/versions/:number',
      summary: 'Make a version current',
      description:
        'Switch back to an older version. The asset ID stays the same.',
      params: [
        { name: 'id', in: 'path', type: 'string', required: true, description: 'Asset ID', example: '6650f1a2b3c4d5e6f7890123' },
        { name: 'number', in: 'path', type: 'number', required: true, description: 'Version number', example: '1' },
      ],
      permission: 'write',
      mockResponse: { status: 200, body: { current: 1 } },
    },
 {
 id: 'delete-asset',
 method: 'DELETE',
 path: '/api/v1/assets/:id',
 summary: 'Delete asset',
 description:
 'Soft-delete an asset. It moves to the trash.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Asset ID',
 example: '6650f1a2b3c4d5e6f7890123',
 },
 ],
 permission: 'delete',
 mockResponse: {
 status: 200,
 body: { success: true, message: 'Asset deleted successfully' },
 },
 },
 ],
 },

 // ── Folders ─────────────────────────────────────────────
 {
 name: 'Folders',
 icon: '📁',
 description: 'Organize assets into a hierarchical folder structure.',
 endpoints: [
 {
 id: 'list-folders',
 method: 'GET',
 path: '/api/v1/folders',
 summary: 'List folders',
 description:
 'List folders as a flat list. With parent, only its direct children, or everything below it with recursive=true.',
 params: [
 {
 name: 'parent',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Parent folder ID',
 },
  { name: 'recursive', in: 'query', type: 'boolean', required: false, description: 'With parent, include every folder below it' },
  { name: 'accessMode', in: 'query', type: 'string', required: false, description: 'restricted or flexible' },
 ],
 permission: 'read',
 mockResponse: {
 status: 200,
 body: {
 folders: [
 MOCK_FOLDER,
 {
 ...MOCK_FOLDER,
 _id: '6650f1a2b3c4d5e6f7890101',
 name: 'Engineering',
 slug: 'engineering',
 path: '/Engineering',
 assetCount: 18,
 },
 {
 ...MOCK_FOLDER,
 _id: '6650f1a2b3c4d5e6f7890102',
 name: 'Social Media',
 slug: 'social-media',
 path: '/Marketing/Social Media',
 parent: '6650f1a2b3c4d5e6f7890100',
 assetCount: 12,
 },
 ],
 },
 },
 },
 {
 id: 'create-folder',
 method: 'POST',
 path: '/api/v1/folders',
 summary: 'Create folder',
 description:
 'Create a new folder. Add parentId to nest it under another.',
 params: [],
 sampleBody: { name: 'Campaign Q1' },
 permission: 'write',
 mockResponse: {
 status: 201,
 body: {
 folder: {
 ...MOCK_FOLDER,
 _id: '6650f1a2b3c4d5e6f7890103',
 name: 'Campaign Q1',
 slug: 'campaign-q1',
 path: '/Marketing/Campaign Q1',
 parent: '6650f1a2b3c4d5e6f7890100',
 assetCount: 0,
 },
 },
 },
 },
 {
 id: 'update-folder',
 method: 'PATCH',
 path: '/api/v1/folders/:id',
 summary: 'Rename folder',
 description: 'Update the folder name or access mode.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Folder ID',
 example: '6650f1a2b3c4d5e6f7890100',
 },
 ],
 sampleBody: { name: 'Marketing v2' },
 permission: 'write',
 mockResponse: {
 status: 200,
 body: {
 folder: {
 ...MOCK_FOLDER,
 name: 'Marketing v2',
 slug: 'marketing-v2',
 },
 },
 },
 },
 {
 id: 'delete-folder',
 method: 'DELETE',
 path: '/api/v1/folders/:id',
 summary: 'Delete folder',
 description: 'Delete a folder and optionally all assets within it.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Folder ID',
 example: '6650f1a2b3c4d5e6f7890100',
 },
 ],
 permission: 'write',
 mockResponse: {
 status: 200,
 body: { success: true, message: 'Folder deleted successfully' },
 },
 },
 ],
 },

 // ── Upload ─────────────────────────────────────────────
 {
 name: 'Upload',
 icon: '⬆️',
 description: 'Get presigned URLs for direct-to-cloud uploads.',
 endpoints: [
 {
 id: 'presigned-upload',
 method: 'POST',
 path: '/api/v1/upload/signed-url',
 summary: 'Get presigned upload URL',
 description:
 'Get a signed URL and upload the file to it with PUT. Add folderId to place it in a folder.',
 params: [],
 sampleBody: { fileName: 'product-shot.png', contentType: 'image/png', sizeBytes: 245760 },
 permission: 'write',
 mockResponse: {
 status: 200,
 body: {
 uploadUrl:
 'https://storage.googleapis.com/im-uploads/ws_abc/tmp/product-shot.png?X-Goog-Signature=abc123...',
 assetId: '6650f1a2b3c4d5e6f789aaaa',
 expiresAt: '2024-12-15T11:00:00.000Z',
 },
 },
 },
      {
        id: 'complete-upload',
        method: 'POST',
        path: '/api/v1/upload/complete',
        summary: 'Complete an upload',
        description:
          'Call after the PUT to the signed URL. The asset is hidden until you do.',
        params: [],
        sampleBody: { assetId: '6650f1a2b3c4d5e6f789aaaa' },
        permission: 'write',
        mockResponse: {
          status: 200,
          body: { assetId: '6650f1a2b3c4d5e6f789aaaa' },
        },
      },
 ],
 },

 // ── AI ─────────────────────────────────────────────────
 {
 name: 'AI',
 icon: '✨',
 description:
 'AI-powered image operations: tagging, background removal, upscaling, generation.',
 endpoints: [
 {
 id: 'ai-auto-tag',
 method: 'POST',
 path: '/api/v1/ai/auto-tag',
 summary: 'Auto-tag image',
 description:
 'Analyze an image with Vertex AI Vision to generate descriptive tags automatically.',
 params: [],
 sampleBody: { assetId: '6650f1a2b3c4d5e6f7890123' },
 permission: 'ai',
 mockResponse: {
 status: 202,
 body: {
 job: {
 ...MOCK_JOB,
 status: 'processing',
 result: null,
 completedAt: null,
 },
 message: 'AI job queued successfully',
 },
 },
 },
 {
 id: 'ai-bg-remove',
 method: 'POST',
 path: '/api/v1/ai/bg-remove',
 summary: 'Remove background',
 description: 'Remove the background of an image using AI segmentation.',
 params: [],
 sampleBody: { assetId: '6650f1a2b3c4d5e6f7890123' },
 permission: 'ai',
 mockResponse: {
 status: 202,
 body: {
 job: {
 ...MOCK_JOB,
 type: 'bg-remove',
 status: 'processing',
 result: null,
 completedAt: null,
 },
 message: 'Background removal job queued',
 },
 },
 },
 {
 id: 'ai-upscale',
 method: 'POST',
 path: '/api/v1/ai/upscale',
 summary: 'Upscale image',
 description:
 'Upscale an image to 2x or 4x resolution using AI super-resolution.',
 params: [],
 sampleBody: { assetId: '6650f1a2b3c4d5e6f7890123', scaleFactor: 2 },
 permission: 'ai',
 mockResponse: {
 status: 202,
 body: {
 job: {
 ...MOCK_JOB,
 type: 'upscale',
 status: 'processing',
 result: null,
 completedAt: null,
 },
 message: 'Upscale job queued',
 },
 },
 },
 {
 id: 'ai-expand',
 method: 'POST',
 path: '/api/v1/ai/expand',
 summary: 'Outpaint / expand image',
 description:
 'Expand an image canvas using AI outpainting (generative fill).',
 params: [],
 sampleBody: { assetId: '6650f1a2b3c4d5e6f7890123', direction: 'right', targetWidth: 1536, targetHeight: 1024 },
 permission: 'ai',
 mockResponse: {
 status: 202,
 body: {
 job: {
 ...MOCK_JOB,
 type: 'expand',
 status: 'processing',
 result: null,
 completedAt: null,
 },
 message: 'Outpaint job queued',
 },
 },
 },
 {
 id: 'ai-generate',
 method: 'POST',
 path: '/api/v1/ai/generate',
 summary: 'Generate image from prompt',
 description:
 'Generate a new image from a text prompt using Vertex AI Imagen.',
 params: [],
 sampleBody: { prompt: 'A futuristic cityscape at sunset, digital art', width: 1024, height: 1024 },
 permission: 'ai',
 mockResponse: {
 status: 202,
 body: {
 job: {
 ...MOCK_JOB,
 type: 'generate',
 status: 'processing',
 result: null,
 completedAt: null,
 },
 message: 'Image generation job queued',
 },
 },
 },
 {
 id: 'ai-job-status',
 method: 'GET',
 path: '/api/v1/ai/jobs/:id',
 summary: 'Get AI job status',
 description:
 'Poll the status of an asynchronous AI job. Returns result when completed.',
 params: [
 {
 name: 'id',
 in: 'path',
 type: 'string',
 required: true,
 description: 'AI Job ID',
 example: '6650f1a2b3c4d5e6f7890200',
 },
 ],
 permission: 'ai',
 mockResponse: {
 status: 200,
 body: { job: MOCK_JOB },
 },
 },
 ],
 },

 // ── Sharing ────────────────────────────────────────────
 {
 name: 'Sharing',
 icon: '🔗',
 description:
 'Create and manage share links for assets and folders with optional password protection and expiry.',
 endpoints: [
 {
 id: 'list-share-links',
 method: 'GET',
 path: '/api/v1/shares',
 summary: 'List share links',
 description:
 'Retrieve all active share links in the workspace. Supports filtering by target type.',
 params: [
 {
 name: 'targetType',
 in: 'query',
 type: 'string',
 required: false,
 description: 'Filter by target type (asset, folder)',
 example: 'folder',
 },
 {
 name: 'active',
 in: 'query',
 type: 'boolean',
 required: false,
 description: 'Filter by active status',
 default: 'true',
 example: 'true',
 },
 ],
 permission: 'read',
 mockResponse: {
 status: 200,
 body: {
 shares: [
 MOCK_SHARE_LINK,
 {
 ...MOCK_SHARE_LINK,
 _id: '6650f1a2b3c4d5e6f7890401',
 token: 'share_xyz789ghi012',
 targetType: 'asset',
 targetId: '6650f1a2b3c4d5e6f7890123',
 targetName: 'hero-banner.jpg',
 accessCount: 5,
 },
 ],
 total: 2,
 },
 },
 },
 {
 id: 'create-share-link',
 method: 'POST',
 path: '/api/v1/shares',
 summary: 'Create share link',
 description:
 'Generate a new share link for an asset or folder. Optionally set a password, expiresIn and maxDownloads.',
 params: [],
 sampleBody: { targetType: 'folder', targetId: '6650f1a2b3c4d5e6f7890100', permission: 'view', expiresIn: 'never', maxDownloads: 100 },
 permission: 'write',
 mockResponse: {
        status: 201,
        body: {
          share: { ...MOCK_SHARE_LINK, shareUrl: 'https://app.example.com/s/share_abc123def456' },
        },
      },
    },
    {
      id: 'resolve-share-link',
 method: 'GET',
 path: '/api/v1/shares/:token',
 summary: 'Get share link',
 description:
 'Get the settings and target of one of your share links.',
 params: [
 {
 name: 'token',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Share link token',
 example: 'share_abc123def456',
 },
 ],
 permission: 'read',
 mockResponse: { status: 200, body: { share: MOCK_SHARE_LINK } },
    },
    {
      id: 'revoke-share-link',
 method: 'DELETE',
 path: '/api/v1/shares/:token',
 summary: 'Revoke share link',
 description:
 'Permanently deactivate a share link. The link will no longer be accessible.',
 params: [
 {
 name: 'token',
 in: 'path',
 type: 'string',
 required: true,
 description: 'Share link token',
 example: 'share_abc123def456',
 },
 ],
 permission: 'write',
 mockResponse: {
 status: 200,
 body: { success: true, share: { token: 'share_abc123def456', isActive: false } },
 },
 },
 ],
 },
];

// ─── Helpers ────────────────────────────────────────────────────────────────

export const METHOD_COLORS: Record<HttpMethod, { bg: string; text: string }> = {
 GET: {
 bg: 'bg-emerald-100 dark:bg-emerald-900/40',
 text: 'text-emerald-700 dark:text-emerald-400',
 },
 POST: {
 bg: 'bg-blue-100 dark:bg-blue-900/40',
 text: 'text-blue-700 dark:text-blue-400',
 },
 PATCH: {
 bg: 'bg-amber-100 dark:bg-amber-900/40',
 text: 'text-amber-700 dark:text-amber-400',
 },
 PUT: {
 bg: 'bg-orange-100 dark:bg-orange-900/40',
 text: 'text-orange-700 dark:text-orange-400',
 },
 DELETE: {
 bg: 'bg-red-100 dark:bg-red-900/40',
 text: 'text-red-700 dark:text-red-400',
 },
};

export function getAllEndpoints(): EndpointDef[] {
 return ENDPOINT_GROUPS.flatMap((g) => g.endpoints);
}
