'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { AppNotification } from '@/lib/types';
import { formatDateTime } from '@/lib/format';

const POLL_INTERVAL_MS = 15_000;
const PREVIEW_LIMIT = 7;

function formatNotificationDate(value: string): string {
  return formatDateTime(value);
}

function playNotificationTone(context: AudioContext | null) {
  if (!context || context.state !== 'running') return;

  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(880, now);
  oscillator.frequency.setValueAtTime(660, now + 0.13);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.34);
}

export default function AdminNotificationBell({ audience = "admin" }: { audience?: "admin" | "customer" }) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const hasInitialLoadRef = useRef(false);
  const soundEnabledRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const aliveRef = useRef(true);
  const rootRef = useRef<HTMLDivElement>(null);

  soundEnabledRef.current = soundEnabled;

  const refresh = useCallback(async () => {
    if (!hasInitialLoadRef.current && aliveRef.current) setIsRefreshing(true);

    try {
      const rows = await api<AppNotification[]>('/notifications/');
      if (!aliveRef.current) return;

      const orderedRows = [...rows].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      if (!hasInitialLoadRef.current) {
        knownIdsRef.current = new Set(orderedRows.map((item) => item.id));
        hasInitialLoadRef.current = true;
      } else {
        const newItems = orderedRows.filter((item) => !knownIdsRef.current.has(item.id));
        for (const item of orderedRows) knownIdsRef.current.add(item.id);
        if (newItems.length > 0 && soundEnabledRef.current) {
          playNotificationTone(audioContextRef.current);
        }
      }

      setNotifications(orderedRows);
      setError(null);
    } catch (e) {
      if (aliveRef.current) {
        setError(e instanceof Error ? e.message : 'دریافت اعلان‌ها ناموفق بود');
      }
    } finally {
      if (aliveRef.current) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);

    return () => {
      aliveRef.current = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !rootRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const unreadCount = notifications.filter((item) => !item.is_read).length;

  const toggleSound = async () => {
    if (soundEnabled) {
      setSoundEnabled(false);
      return;
    }

    try {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) {
        setError('مرورگر شما پخش صدای اعلان را پشتیبانی نمی‌کند');
        return;
      }

      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextClass();
      }
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }
      setSoundEnabled(true);
      playNotificationTone(audioContextRef.current);
      setError(null);
    } catch {
      setError('فعال‌سازی صدای اعلان در این مرورگر ممکن نشد');
    }
  };

  const markRead = async (id: string) => {
    try {
      const updated = await api<AppNotification>(`/notifications/mark-read/${encodeURIComponent(id)}`, {
        method: 'POST',
      });
      setNotifications((current) => current.map((item) => item.id === id ? updated : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'علامت‌گذاری اعلان ناموفق بود');
    }
  };

  const preview = notifications.slice(0, PREVIEW_LIMIT);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        aria-label={`اعلان‌ها، ${unreadCount} اعلان خوانده‌نشده`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-brand-sand bg-white text-brand-dark transition hover:bg-brand-cream"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '۹۹+' : new Intl.NumberFormat('fa-IR').format(unreadCount)}
          </span>
        )}
      </button>

      {isOpen && (
          <section
            role="dialog"
            aria-label={audience === "admin" ? "اعلان‌های مدیریت" : "اعلان‌های حساب کاربری"}
            className="absolute left-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-brand-sand bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-brand-sand/70 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-brand-dark">{audience === "admin" ? "اعلان‌های مدیریت" : "اعلان‌های شما"}</h2>
                <p className="mt-0.5 text-xs text-brand-bronze">
                  {new Intl.NumberFormat('fa-IR').format(unreadCount)} خوانده‌نشده
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSound}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${soundEnabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-brand-sand bg-brand-cream text-brand-deep'}`}
                  title="فعال‌سازی صدا نیازمند یک کلیک کاربر است"
                >
                  {soundEnabled ? '🔔 صدا روشن' : '🔕 فعال‌سازی صدا'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="بستن پنجره اعلان‌ها"
                  title="بستن"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-sand text-brand-deep transition hover:bg-brand-cream"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </div>

            {error && <p role="alert" className="px-4 pt-3 text-xs text-rose-700">{error}</p>}

            <div className="max-h-[min(65vh,28rem)] overflow-y-auto">
              {isRefreshing && notifications.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-brand-bronze">در حال دریافت اعلان‌ها...</p>
              ) : preview.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-brand-bronze">اعلانی برای نمایش وجود ندارد.</p>
              ) : (
                <ul className="divide-y divide-brand-sand/60">
                  {preview.map((item) => (
                    <li key={item.id} className={`px-4 py-3 ${item.is_read ? 'bg-white' : 'bg-brand-cream/60'}`}>
                      <div className="flex items-start gap-2">
                        {!item.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" aria-label="خوانده‌نشده" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-brand-dark">{item.title}</p>
                          {item.message && <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-brand-deep">{item.message}</p>}
                          <p className="mt-1 text-[11px] text-brand-bronze">{formatNotificationDate(item.created_at)}</p>
                          {!item.is_read && (
                            <button type="button" onClick={() => void markRead(item.id)} className="mt-2 text-xs font-semibold text-brand-bronze underline underline-offset-2 hover:text-brand-dark">
                              علامت‌گذاری به‌عنوان خوانده‌شده
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-brand-sand/70 px-4 py-3">
              <button type="button" onClick={() => void refresh()} className="text-xs text-brand-bronze hover:text-brand-dark">
                بروزرسانی
              </button>
              <Link href={audience === "admin" ? "/admin/notifications" : "/account"} onClick={() => setIsOpen(false)} className="text-xs font-semibold text-brand-dark hover:underline">
                مشاهده اعلان‌ها ←
              </Link>
            </div>
          </section>
      )}
    </div>
  );
}
