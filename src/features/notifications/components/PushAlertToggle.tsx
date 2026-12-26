'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  removePushSubscription,
  savePushSubscription,
} from '@/features/notifications/actions';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PushAlertToggle() {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !vapidPublicKey ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return;
    }

    let cancelled = false;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (cancelled) return;
        setSupported(true);
        setSubscribed(Boolean(sub));
      })
      .catch(() => {
        if (!cancelled) setSupported(false);
      });

    return () => {
      cancelled = true;
    };
  }, [vapidPublicKey]);

  const handleToggle = async () => {
    if (!supported || !vapidPublicKey) return;
    setBusy(true);
    setStatusNote(null);

    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();

      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await removePushSubscription(endpoint);
        setSubscribed(false);
        setStatusNote('Alertas de lembrete desativados neste aparelho.');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setStatusNote(
            'Permissão negada no navegador. Ative notificações nas configurações do aparelho.'
          );
          setBusy(false);
          return;
        }

        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });

        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
          throw new Error('Dados de assinatura incompletos.');
        }

        const res = await savePushSubscription({
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        });

        if (res.success) {
          setSubscribed(true);
          setStatusNote('Alertas de 2h antes ativados neste aparelho!');
        } else {
          setStatusNote(res.error || 'Não foi possível ativar alertas.');
        }
      }
    } catch {
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      setStatusNote(
        isIOS
          ? 'No iPhone, toque em Compartilhar → Adicionar à Tela de Início para ativar alertas.'
          : 'Não foi possível ativar notificações neste navegador.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (!supported) {
    return null;
  }

  return (
    <div className="relative inline-flex flex-col items-end">
      <Button
        type="button"
        variant={subscribed ? 'secondary' : 'outline'}
        size="sm"
        disabled={busy}
        onClick={handleToggle}
        className="rounded-full h-10 px-3.5 text-xs font-medium"
        title={
          subscribed
            ? 'Alertas automáticos de 2h antes ativados neste aparelho'
            : 'Receber notificação no celular/PC 2h antes de cada atendimento'
        }
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
        ) : subscribed ? (
          <Bell className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
        ) : (
          <BellOff className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" aria-hidden="true" />
        )}
        {subscribed ? 'Alertas 2h ativos' : 'Ativar alertas 2h'}
      </Button>

      {statusNote && (
        <span
          role="status"
          aria-live="polite"
          className="text-[11px] text-muted-foreground mt-1 max-w-xs text-right"
        >
          {statusNote}
        </span>
      )}
    </div>
  );
}
