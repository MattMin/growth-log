'use client';

import { Button } from '@heroui/react';
import { Share } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { localDate } from '@/lib/calendar-age';
import { Panel } from './GameUI';

function preserveOverviewEffects(clone: Document, body: HTMLElement) {
  // The canvas renderer clips outer shadows on buttons with overflow: hidden.
  const buttons = body.querySelectorAll<HTMLElement>('.player .button, .overview .button.power, .overview .button.new');
  for (const button of buttons) button.style.overflow = 'visible';

  const cards = body.querySelectorAll<HTMLElement>('.overview .power');
  const firstCard = cards[0];
  if (!firstCard || !clone.defaultView) return;
  const filter = clone.defaultView.getComputedStyle(firstCard).filter;
  const colors = filter.match(/^saturate\(([\d.]+)\) brightness\(([\d.]+)\)$/);
  if (!colors) return;

  if (typeof clone.createElement('canvas').getContext('2d')?.filter === 'string') return;

  const [, saturation, brightness] = colors;
  // WebKit can render this color filter as SVG when canvas filter functions are unavailable.
  body.insertAdjacentHTML('beforeend', `<svg style="position:absolute" width="0" height="0" aria-hidden="true">
    <filter id="overview-image-colors" color-interpolation-filters="sRGB">
      <feColorMatrix type="saturate" values="${saturation}"/>
      <feComponentTransfer>
        <feFuncR type="linear" slope="${brightness}"/>
        <feFuncG type="linear" slope="${brightness}"/>
        <feFuncB type="linear" slope="${brightness}"/>
      </feComponentTransfer>
    </filter>
  </svg>`);
  for (const card of cards) card.style.filter = 'url(#overview-image-colors)';
}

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
      const { default: renderCanvas } = await import('html2canvas-pro');
      await document.fonts.ready;
      if (overviewRef.current !== overview) return;
      const navigation = overview.querySelector('nav');
      const bounds = main.getBoundingClientRect();
      const width = Math.ceil(bounds.width);
      const paddingTop = parseFloat(getComputedStyle(main).paddingTop);
      const visibleHeight = (window.visualViewport?.height ?? window.innerHeight) - (navigation?.offsetHeight ?? 0);
      const height = Math.ceil(Math.max(visibleHeight, paddingTop + overview.offsetHeight + 16));
      // The page background is painted by body::before, outside the overview.
      const canvas = await renderCanvas(document.body, {
        x: bounds.left + window.scrollX,
        width,
        height,
        scrollY: 0,
        scale: Math.min(window.devicePixelRatio || 1, 2),
        ignoreElements: node => node === navigation || (node.parentElement === document.body && node !== main),
        onclone: preserveOverviewEffects,
        logging: false,
      });
      const blob = await new Promise<Blob | null>(resolve => {
        canvas.toBlob(resolve, 'image/png');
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
