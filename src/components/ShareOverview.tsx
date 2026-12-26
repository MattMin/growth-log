'use client';

import { Button } from '@heroui/react';
import { Share } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { localDate } from '@/lib/calendar-age';
import { Panel, Options } from './GameUI';
import { useTheme } from '@/contexts/ThemeContext';
import type { GrowthRecord } from '@/lib/types';
import { drawShareCard } from '@/lib/share-card';

export default function ShareOverview({ name, birthDate, records, disabled }: {
  name: string;
  birthDate: string;
  records: GrowthRecord[];
  disabled: boolean;
}) {
  const { theme } = useTheme();
  const [privacy, setPrivacy] = useState<'family' | 'hidden' | 'public'>(() => {
    try {
      const saved = localStorage.getItem('growth-log-share-mode');
      if (saved === 'hidden' || saved === 'public') return saved;
    } catch { /* Preferences may be unavailable. */ }
    return 'family';
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [image, setImage] = useState<{ file: File; preview: string }>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (image) return () => URL.revokeObjectURL(image.preview);
  }, [image]);

  const capture = async (mode = privacy) => {
    if (capturing) return;
    setPrivacy(mode);
    try { localStorage.setItem('growth-log-share-mode', mode); } catch { /* Keep in memory. */ }
    setOpen(true);
    setCapturing(true);
    setImage(undefined);
    setError('');
    try {
      await document.fonts.ready;
      if (!buttonRef.current) return;
      const canvas = drawShareCard(mode === 'family' ? name : '', birthDate, records, theme === 'dark', mode === 'public');
      const blob = await new Promise<Blob | null>(resolve => {
        canvas.toBlob(resolve, 'image/png');
      });
      if (!blob) throw new Error('无法生成 PNG');
      if (buttonRef.current) {
        setImage({
          file: new File([blob], `成长概览-${mode === 'public' ? localDate().slice(0, 7) : localDate()}.png`, { type: 'image/png' }),
          preview: URL.createObjectURL(blob),
        });
      }
    } catch {
      if (buttonRef.current) setError('无法生成概览图片，请重试。');
    } finally {
      setCapturing(false);
    }
  };

  const share = async (file: File) => {
    setSharing(true);
    setError('');
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setError('无法打开系统分享，请先保存图片。');
      }
    } finally {
      setSharing(false);
    }
  };

  const close = () => {
    setOpen(false);
    setImage(undefined);
    setError('');
  };

  return (
    <>
      <Button ref={buttonRef} isIconOnly variant="ghost" aria-busy={capturing} isDisabled={disabled || capturing}
        aria-label={capturing ? '正在生成概览图片' : '分享成长概览'} onPress={() => capture()}><Share /></Button>
      {open && (
        <Panel title="分享成长概览" busy={capturing || sharing} onClose={close}>
          {capturing && <p role="status">正在生成概览图片…</p>}
          {image && (
            <>
              {/* The preview is a locally generated PNG. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="overview-preview" src={image.preview} alt="成长概览图片预览" />
              <Options label="分享范围" items={['家庭分享', '公开分享'] as const}
                value={privacy === 'public' ? '公开分享' : '家庭分享'}
                onChange={mode => { if (!sharing) void capture(mode === '公开分享' ? 'public' : 'hidden'); }} />
              {privacy === 'public' ? <small>隐藏姓名，仅显示月龄和年月。图片仍包含测量值。</small> :
              <label className="share-privacy">
                <input type="checkbox" checked={privacy === 'hidden'} disabled={sharing}
                  onChange={event => void capture(event.target.checked ? 'hidden' : 'family')} />
                隐藏名字
              </label>}
              {navigator.canShare?.({ files: [image.file] }) && (
                <Button className="w-full" isDisabled={sharing} onPress={() => share(image.file)}>分享图片</Button>
              )}
              <Button variant="secondary" isDisabled={sharing} onPress={() => {
                const link = document.createElement('a');
                link.href = image.preview;
                link.download = image.file.name;
                link.click();
              }}>保存图片</Button>
            </>
          )}
          {error && <p role="alert" className="red">{error}</p>}
          {error && !image && <Button variant="secondary" onPress={() => capture()}>重新生成</Button>}
        </Panel>
      )}
    </>
  );
}
