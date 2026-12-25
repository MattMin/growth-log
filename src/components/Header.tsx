'use client';

import { Button } from '@heroui/react';
import { ArrowDownToLine, Sprout } from 'lucide-react';
import ThemeToggle from './ThemeToggle';

export default function Header({ onImport }: { onImport: () => void }) {
  return (
    <header>
      <span className="brand"><Sprout />成长记录</span>
      <div>
        <Button isIconOnly variant="ghost" aria-label="通过 ID 导入" onPress={onImport}><ArrowDownToLine /></Button>
        <ThemeToggle />
      </div>
    </header>
  );
}
