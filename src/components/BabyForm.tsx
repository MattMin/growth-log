'use client';

import { Baby } from '@/lib/types';
import { useState, useRef } from 'react';

import { Button, Input, Switch } from '@heroui/react';
import { Camera } from 'lucide-react';
import { Options, Panel, Portrait } from './GameUI';

interface BabyFormProps {
  saving?: boolean;
  baby?: Baby | null;
  onSave: (baby: Baby) => void;
  onCancel: () => void;
}

export default function BabyForm({ saving, baby, onSave, onCancel }: BabyFormProps) {
  const [name, setName] = useState(baby?.name ?? '');
  const [birthDate, setBirthDate] = useState(baby?.birthDate ?? '');
  const [gender, setGender] = useState<'male' | 'female'>(baby?.gender ?? 'male');
  const [prematureBirthDate, setPrematureBirthDate] = useState(baby?.prematureBirthDate ?? '');
  const [isPremature, setIsPremature] = useState(Boolean(baby?.prematureBirthDate));
  const [newAvatar, setAvatar] = useState<string>();
  const avatar = newAvatar ?? baby?.avatar;
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d')!;

        // Crop to square from center
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

        setAvatar(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      id: baby?.id,
      recordName: baby?.recordName,
      name,
      birthDate,
      gender,
      prematureBirthDate: isPremature ? prematureBirthDate : undefined,
      avatar: baby?.id ? newAvatar : avatar,
    });
  };

  return (
    <Panel title={baby ? '编辑宝宝' : '添加宝宝'} busy={saving} onClose={onCancel}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <button type="button" className="portrait block" aria-label="选择头像" onClick={() => avatarInputRef.current?.click()}>
          <Portrait avatar={avatar} gender={gender} size={72} /><Camera />
        </button>
        <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarChange} hidden />
        <label className="field">姓名
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="宝宝的名字" required />
        </label>
        <label className="field">出生日期
          <Input type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} required />
        </label>
        <Options label="性别" items={['male', 'female'] as const} value={gender} onChange={setGender}
          describe={key => key === 'male' ? '男孩' : '女孩'} />
        <div className="between">早产儿
          <Switch isSelected={isPremature} onChange={setIsPremature}>
            <Switch.Content aria-label="早产儿"><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content>
          </Switch>
        </div>
        {isPremature && (
          <label className="field">预产期
            <Input type="date" value={prematureBirthDate} onChange={e => setPrematureBirthDate(e.target.value)} />
          </label>
        )}
        <Button className="w-full" type="submit" isDisabled={saving || !name.trim() || !birthDate}>完成</Button>
      </form>
    </Panel>
  );
}
