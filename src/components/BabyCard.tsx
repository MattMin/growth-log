'use client';

import { Baby } from '@/lib/types';
import { calendarAge, localDate } from '@/lib/calendar-age';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

interface BabyCardProps {
  baby: Baby;
  onEdit: (baby: Baby) => void;
  onDelete: (id: string) => void;
  onManage?: () => void;
  loadAvatar?: (babyId: string) => Promise<string | undefined>;
}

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

  return (
    <div ref={cardRef} className="relative overflow-hidden rounded-2xl">
      {/* Action buttons behind */}
      <div className="absolute right-0 top-0 bottom-0 flex items-stretch" style={{ width: ACTION_WIDTH }}>
        <button
          onClick={() => { closeSwiped(); onEdit({ ...baby, avatar: avatarSrc }); }}
          className="flex-1 flex items-center justify-center bg-blue-500 text-white text-sm font-medium"
        >
          编辑
        </button>
        <button
          onClick={() => { closeSwiped(); if (babyKey) onDelete(babyKey); }}
          className="flex-1 flex items-center justify-center bg-red-500 text-white text-sm font-medium"
        >
          删除
        </button>
      </div>

      {/* Swipeable card */}
      <div
        className="relative bg-white dark:bg-gray-800 shadow-sm border border-gray-100 dark:border-gray-700 p-5 transition-transform duration-150 ease-out"
        style={{ transform: `translateX(${offsetX}px)` }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <Link href={`/dashboard/baby/${babyKey}`} className="block">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-100 to-pink-100 dark:from-blue-900 dark:to-pink-900 flex items-center justify-center text-2xl flex-shrink-0 overflow-hidden">
              {avatarSrc ? (
                <img src={avatarSrc} alt={baby.name} className="w-full h-full object-cover" />
              ) : (
                baby.gender === 'male' ? '👦' : '👧'
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 truncate">
                {baby.name}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">{age}</p>
              {correctedAge && (
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  校正年龄：{correctedAge}
                </p>
              )}
            </div>
          </div>
        </Link>
        {baby.role && (
          <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 text-xs dark:border-gray-700">
            <span className="text-gray-500">{baby.role === 'owner' ? '所有者' : '共同编辑'}</span>
            <button className="text-blue-500" onClick={handleCopyId}>复制宝宝 ID</button>
            {onManage && <button className="text-blue-500" onClick={onManage}>共享与恢复</button>}
          </div>
        )}
      </div>
    </div>
  );
}
