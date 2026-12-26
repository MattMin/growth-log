'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useData } from '@/contexts/DataContext';

type Connection = EventTarget & { effectiveType?: string; rtt?: number };

export default function NetworkStatus() {
  const { isSupabase } = useData();
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      // Private browsing / restricted storage must not block normal online use.
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    const update = () => {
      const slow = ['slow-2g', '2g'].includes(connection?.effectiveType ?? '') || (connection?.rtt ?? 0) >= 1000;
      if (!navigator.onLine) {
        setMessage(isSupabase ? '当前离线，云端修改无法保存，联网后请重试。' : '当前离线，正在使用本机数据。');
      } else setMessage(slow ? '网络较慢，请等待操作结果。' : '');
    };
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    connection?.addEventListener('change', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      connection?.removeEventListener('change', update);
    };
  }, [isSupabase]);
  return <div role="status">{message && <div className="network-note"><WifiOff size={18} />{message}</div>}</div>;
}
