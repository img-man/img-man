// SPDX-License-Identifier: Apache-2.0
'use client';

/**
 * /embed/picker?token=imgp_...  — media picker for another website.
 * Optional: max (how many may be selected, default 1).
 */
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AssetPickerFrame } from '@/components/embed/asset-picker-frame';

function Picker() {
  const params = useSearchParams();
  const max = Math.min(50, Math.max(1, Math.floor(Number(params.get('max'))) || 1));
  return <AssetPickerFrame token={params.get('token') ?? ''} max={max} />;
}

export default function PickerPage() {
  return (
    <Suspense fallback={null}>
      <Picker />
    </Suspense>
  );
}
