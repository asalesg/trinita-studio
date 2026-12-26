'use client';

import React, { useState } from 'react';
import { changeOwnPassword } from '@/features/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { KeyRound, CheckCircle2 } from 'lucide-react';

export default function ChangePasswordButton() {
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleOpen = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setSaved(false);
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (newPassword.trim().length < 4) {
      setError('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }

    setBusy(true);
    const res = await changeOwnPassword({
      currentPassword: currentPassword || undefined,
      newPassword,
    });
    setBusy(false);

    if (res.success) {
      setSaved(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setOpen(false), 1200);
    } else {
      setError(res.error || 'Erro ao salvar sua senha.');
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleOpen}
        className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
        aria-label="Definir ou alterar minha senha"
        title="Minha senha de acesso"
      >
        <KeyRound className="h-4 w-4" aria-hidden="true" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl bg-card border-border text-card-foreground">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Minha Senha de Acesso
            </DialogTitle>
            <DialogDescription>
              Defina ou altere a senha usada para entrar com seu e-mail no Trinitá Studio.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
              >
                {error}
              </div>
            )}

            {saved && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 rounded-xl bg-confirmed-bg border border-confirmed-border text-confirmed-fg text-xs font-medium flex items-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Senha atualizada com sucesso!
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ownCurrentPassword" className="text-xs">
                Senha atual (deixe vazio se for o primeiro cadastro de senha)
              </Label>
              <Input
                id="ownCurrentPassword"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Opcional no primeiro acesso"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ownNewPassword" className="text-xs">
                Nova senha (mínimo 4 caracteres)
              </Label>
              <Input
                id="ownNewPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ownConfirmPassword" className="text-xs">
                Confirmar nova senha
              </Label>
              <Input
                id="ownConfirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                className="rounded-full"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={busy}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {busy ? 'Salvando…' : 'Salvar senha'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
