'use client';

import { Baby } from '@/lib/types';
import { calendarAge, localDate } from '@/lib/calendar-age';
import { Button } from '@heroui/react';
import { Baby as Head, ChevronRight, Ellipsis, Ruler, Users, Weight } from 'lucide-react';
import { Portrait } from './GameUI';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

interface BabyCardProps {
  baby: Baby;
  onEdit: (baby: Baby) => void;
  onDelete: (id: string) => void;
  onManage?: () => void;
  loadAvatar?: (babyId: string) => Promise<string | undefined>;
}

const metrics = [
  { type: 'height', label: '身高', Icon: Ruler },
  { type: 'weight', label: '体重', Icon: Weight },
  { type: 'headCircumference', label: '头围', Icon: Head },
] as const;

export default function BabyCard({ baby, onEdit, onDelete, onManage, loadAvatar }: BabyCardProps) {
  const today = localDate();
  const age = calendarAge(baby.birthDate, today);
  const dueDate = baby.prematureBirthDate;
  const correctedAge = dueDate && dueDate > baby.birthDate
    ? (today < dueDate ? '尚未到预产期' : calendarAge(dueDate, today))
    : null;

  const babyKey = baby.id || baby.recordName || '';
  const [offsetX, setOffsetX] = useState(0);
  const [swiped, setSwiped] = useState(false);
  const [pressedMetric, setPressedMetric] = useState<string | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const currentXRef = useRef(0);
  const isDraggingRef = useRef(false);
  const isVerticalRef = useRef(false);
  const [loaded, setLoaded] = useState<string>();
  const avatarSrc = baby.avatar ?? loaded;
  const [shouldLoadAvatar, setShouldLoadAvatar] = useState(() => typeof IntersectionObserver === 'undefined');
  const cardRef = useRef<HTMLDivElement | null>(null);

  const ACTION_WIDTH = 140;

  useEffect(() => {
    if (avatarSrc || !babyKey || !loadAvatar) return;

    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldLoadAvatar(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' }
    );

    if (cardRef.current) observer.observe(cardRef.current);

    return () => {
      observer.disconnect();
    };
  }, [avatarSrc, babyKey, loadAvatar]);

  useEffect(() => {
    if (!shouldLoadAvatar || avatarSrc || !babyKey || !loadAvatar) return;

    let active = true;
    loadAvatar(babyKey).then((loadedAvatar) => {
      if (active && loadedAvatar) {
        setLoaded(loadedAvatar);
      }
    });

    return () => {
      active = false;
    };
  }, [shouldLoadAvatar, avatarSrc, babyKey, loadAvatar]);

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    currentXRef.current = swiped ? -ACTION_WIDTH : 0;
    isDraggingRef.current = false;
    isVerticalRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const dx = e.touches[0].clientX - startXRef.current;
    const dy = e.touches[0].clientY - startYRef.current;

    if (!isDraggingRef.current && !isVerticalRef.current) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 5) {
        isVerticalRef.current = true;
        return;
      }
      if (Math.abs(dx) > 5) {
        isDraggingRef.current = true;
      }
    }

    if (isVerticalRef.current) return;
    if (!isDraggingRef.current) return;

    const newX = currentXRef.current + dx;
    const clamped = Math.max(-ACTION_WIDTH, Math.min(0, newX));
    setOffsetX(clamped);
  };

  const handleTouchEnd = () => {
    if (isVerticalRef.current) return;
    if (offsetX < -ACTION_WIDTH / 2) {
      setOffsetX(-ACTION_WIDTH);
      setSwiped(true);
    } else {
      setOffsetX(0);
      setSwiped(false);
    }
    isDraggingRef.current = false;
  };

  const closeSwiped = () => {
    setOffsetX(0);
    setSwiped(false);
  };

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(babyKey);
      alert('已复制宝宝 ID，仅已授权设备可使用。新设备请使用分享 ID。');
    } catch {
      prompt('宝宝 ID（仅已授权设备可使用）', babyKey);
    }
  };

  const href = '/dashboard/baby/' + encodeURIComponent(babyKey);
  return (
    <div ref={cardRef} className="baby-card">
      <div hidden={!swiped && !offsetX} className="absolute inset-y-0 right-0" style={{ width: ACTION_WIDTH }}>
        <button tabIndex={swiped ? 0 : -1} disabled={Boolean(baby.id && !baby.version)} className="h-full w-1/2 bg-blue-700 text-white disabled:opacity-50"
          onClick={() => { closeSwiped(); onEdit({ ...baby, avatar: avatarSrc }); }}>编辑</button>
        <button tabIndex={swiped ? 0 : -1} className="h-full w-1/2 bg-red-700 text-white"
          onClick={() => { closeSwiped(); if (babyKey) onDelete(babyKey); }}>{baby.role ? '移除' : '删除'}</button>
      </div>
      <article style={{ transform: 'translateX(' + offsetX + 'px)' }}
        onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} onTouchCancel={closeSwiped}>
        <div className="between">
          <Link href={href} prefetch className="profile">
            <Portrait gender={baby.gender} avatar={avatarSrc} />
            <div className="min-w-0">
              <h2>{baby.name}<ChevronRight size={16} /></h2>
              <small>{baby.gender === 'male' ? '男孩' : '女孩'} · {age}</small>
              {correctedAge && <small>校正年龄 {correctedAge}</small>}
            </div>
          </Link>
          <Button isIconOnly variant="ghost" aria-label={'管理' + baby.name} aria-expanded={swiped}
            onPress={() => {
              if (swiped) closeSwiped();
              else { setOffsetX(-ACTION_WIDTH); setSwiped(true); }
            }}><Ellipsis /></Button>
        </div>
        <div className="metrics" onPointerUp={() => setPressedMetric(null)} onPointerCancel={() => setPressedMetric(null)}>
          {metrics.map(({ type, label, Icon }) => (
            <Link key={type} href={href + '?measure=' + type}
              data-pressed={pressedMetric === type || undefined}
              onPointerDown={event => { if (event.pointerType !== 'mouse') setPressedMetric(type); }}>
              <Icon />{label}
            </Link>
          ))}
        </div>
        {baby.role && (
          <div className="between foot">
            <small><Users />{baby.role === 'owner' ? '所有者' : '共同编辑'}</small>
            <Button variant="ghost" onPress={handleCopyId}>复制宝宝 ID</Button>
            {onManage && <Button variant="ghost" onPress={onManage}>共享与恢复</Button>}
          </div>
        )}
      </article>
    </div>
  );
}
