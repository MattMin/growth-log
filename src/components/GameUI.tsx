'use client';

import { Button, Modal, Tabs } from '@heroui/react';
import { X } from 'lucide-react';
import { useRef, type PointerEvent, type ReactNode } from 'react';
import type { Baby } from '@/lib/types';

// Keep the overlay anchored to the visible area when iOS pans the layout viewport.
function followViewport(node: HTMLDivElement | null) {
  const viewport = window.visualViewport;
  if (!node || !viewport) return;
  const update = () => {
    node.style.setProperty('--sheet-top', viewport.offsetTop + 'px');
    node.style.setProperty('--sheet-height', viewport.height + 'px');
    const field = document.activeElement;
    if (field instanceof HTMLInputElement && node.contains(field)) {
      field.scrollIntoView({ block: 'nearest' });
    }
  };
  update();
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  return () => {
    viewport.removeEventListener('resize', update);
    viewport.removeEventListener('scroll', update);
  };
}

function SheetHandle({ close }: { close: () => void }) {
  const drag = useRef<{ id: number; start: number; sheet: HTMLElement } | null>(null);
  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    active.sheet.removeAttribute('data-dragging');
    active.sheet.style.removeProperty('translate');
    if (event.type === 'pointerup' && event.clientY - active.start >= 80) close();
  }
  return (
    <div aria-hidden className="sheet-handle"
      onPointerDown={event => {
        const sheet = event.currentTarget.closest<HTMLElement>('[role="dialog"]');
        if (!sheet || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, start: event.clientY, sheet };
        sheet.dataset.dragging = 'true';
      }}
      onPointerMove={event => {
        const active = drag.current;
        if (active?.id === event.pointerId) {
          active.sheet.style.translate = '0 ' + Math.max(0, event.clientY - active.start) + 'px';
        }
      }}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
  );
}

export function Panel({ title, children, onClose, busy = false, footer }: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  busy?: boolean;
  footer?: ReactNode;
}) {
  const close = () => { if (!busy) onClose?.(); };
  return (
    <Modal.Backdrop ref={followViewport} isOpen isDismissable={false} isKeyboardDismissDisabled={busy || !onClose}
      onOpenChange={open => { if (!open) close(); }}>
      <Modal.Container placement="auto">
        <Modal.Dialog>
          {onClose && <SheetHandle close={close} />}
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            {onClose && <Button isIconOnly variant="ghost" aria-label="关闭" isDisabled={busy} onPress={close}><X /></Button>}
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function Options<T extends string>({ label, items, value, onChange, describe }: {
  label: string;
  items: readonly T[];
  value: T;
  onChange: (key: T) => void;
  describe?: (key: T) => string;
}) {
  return (
    <Tabs selectedKey={value} onSelectionChange={key => {
      const item = items.find(option => option === key);
      if (item) onChange(item);
    }}>
      <Tabs.ListContainer>
        <Tabs.List aria-label={label}>
          {items.map(item => (
            <Tabs.Tab key={item} id={item}>{describe ? describe(item) : item}<Tabs.Indicator /></Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

export function Portrait({ gender, avatar, size = 58 }: {
  gender: Baby['gender']; avatar?: string; size?: number;
}) {
  if (avatar) {
    // User photos are already cropped data URLs.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="bear" alt="" width={size} style={{ height: size }} src={avatar} />;
  }
  return (
    <svg className="bear" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M0 12L64 0V13L0 31Z" fill="#ffffff44" />
      <g stroke="#182445" strokeWidth="3.3" strokeLinejoin="round" fill={gender === 'female' ? '#ffc6ae' : '#ffb32b'}>
        {[14, 50].map(x => (
          <g key={x}><circle cx={x} cy="17" r="10" /><circle cx={x} cy="17" r="4" stroke="none" fill="#e57638" /></g>
        ))}
        <path d="M6 39Q5 10 32 11Q59 11 58 39Q64 60 33 60Q0 60 6 39Z" />
        <path d="M23 16Q16 6 33 4Q28 8 33 10Q41 8 42 15" fill="#ffce41" />
        <ellipse cx="32" cy="44" rx="14" ry="11" stroke="none" fill="#fff3c4" />
        <path d="M20 30v4m24-4v4M30 40h4l-2 2zM27 46q5 6 10 0" fill="none" strokeLinecap="round" />
        <path d="M13 41h4m30 0h4" strokeLinecap="round" stroke="#ee7148" strokeWidth="5" />
      </g>
    </svg>
  );
}
