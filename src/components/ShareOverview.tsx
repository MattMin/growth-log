'use client';

import { Button } from '@heroui/react';
import { Share } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { localDate } from '@/lib/calendar-age';
import { Panel } from './GameUI';

export default function ShareOverview({ overviewRef }: {
  overviewRef: RefObject<HTMLDivElement | null>;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [capturing, setCapturing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [image, setImage] = useState<{ file: File; preview: string }>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (image) return () => URL.revokeObjectURL(image.preview);
  }, [image]);

  const capture = async () => {
    const overview = overviewRef.current;
    const main = overview?.closest('main');
    if (!overview || !main || capturing) return;
    setCapturing(true);
    setError('');
    try {
      const { toBlob } = await import('html-to-image');
      await document.fonts.ready;
      if (overviewRef.current !== overview) return;
      const navigation = overview.querySelector('nav');
      const bounds = main.getBoundingClientRect();
      const width = Math.ceil(bounds.width);
      const paddingTop = parseFloat(getComputedStyle(main).paddingTop);
      const visibleHeight = (window.visualViewport?.height ?? window.innerHeight) - (navigation?.offsetHeight ?? 0);
      const height = Math.ceil(Math.max(visibleHeight, paddingTop + overview.offsetHeight + 16));
      const background = getComputedStyle(document.body, '::before').backgroundImage;
      const blob = await toBlob(main, {
        width,
        height,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        backgroundColor: getComputedStyle(document.body).backgroundColor,
        filter: node => node !== navigation,
        style: {
          boxSizing: 'border-box',
          paddingBottom: '0',
          margin: '0',
          backgroundImage: background,
          backgroundSize: `${document.documentElement.clientWidth}px ${Math.max(height, window.innerHeight)}px`,
          backgroundPosition: 'center top',
          backgroundRepeat: 'no-repeat',
        },
      });
      if (!blob) throw new Error('无法生成 PNG');
      if (buttonRef.current) {
        setImage({
          file: new File([blob], `成长概览-${localDate()}.png`, { type: 'image/png' }),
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
    setImage(undefined);
    setError('');
  };

  return (
    <>
      <Button ref={buttonRef} isIconOnly variant="ghost" aria-busy={capturing}
        aria-label={capturing ? '正在生成概览图片' : '分享成长概览'} onPress={capture}><Share /></Button>
      {(image || error) && (
        <Panel title="分享成长概览" busy={sharing} onClose={close}>
          {image && (
            <>
              {/* The preview is a locally generated PNG. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="overview-preview" src={image.preview} alt="成长概览图片预览" />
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
        </Panel>
      )}
    </>
  );
}
