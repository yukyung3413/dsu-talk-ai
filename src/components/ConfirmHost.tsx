"use client";

import { create } from "zustand";
import { AlertTriangle } from "lucide-react";
import { Button, Modal } from "./ui";

/**
 * 화면 안 확인창 — 브라우저 confirm()/alert()은 일부 환경(앱 내장 브라우저 등)에서 막혀 있어서 대신 사용
 *
 *   if (!(await askConfirm({ title: "삭제할까요?", body: "되돌릴 수 없어요.", danger: true }))) return;
 *   await showNotice({ title: "메일 쓰기는 지원하지 않아요" });
 *
 * <ConfirmHost />는 로그인 후 레이아웃에 한 번만 둠.
 */

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string | null; // null이면 취소 버튼 없음 (안내창)
  danger?: boolean;
}

interface ConfirmState {
  current: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
}

const useConfirmStore = create<ConfirmState>(() => ({ current: null }));

export function askConfirm(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirmStore.getState().current?.resolve(false); // 이전 창이 떠 있으면 취소로 닫음
    useConfirmStore.setState({ current: { ...opts, resolve } });
  });
}

/** 확인 버튼만 있는 안내창 */
export function showNotice(opts: Omit<ConfirmOptions, "cancelLabel" | "danger">) {
  return askConfirm({ confirmLabel: "확인", ...opts, cancelLabel: null }).then(() => undefined);
}

export function ConfirmHost() {
  const current = useConfirmStore((s) => s.current);
  if (!current) return null;
  const done = (ok: boolean) => {
    useConfirmStore.setState({ current: null });
    current.resolve(ok);
  };
  return (
    <Modal
      open
      onClose={() => done(false)}
      title={current.title}
      footer={
        <>
          {current.cancelLabel !== null && (
            <Button variant="ghost" onClick={() => done(false)}>
              {current.cancelLabel ?? "취소"}
            </Button>
          )}
          <Button autoFocus className={current.danger ? "bg-rose-600 hover:bg-rose-700" : undefined} onClick={() => done(true)}>
            {current.confirmLabel ?? "확인"}
          </Button>
        </>
      }
    >
      {current.body && (
        <p className="flex items-start gap-2 text-sm leading-relaxed whitespace-pre-line text-slate-600">
          {current.danger && <AlertTriangle size={16} className="mt-0.5 shrink-0 text-rose-500" />}
          {current.body}
        </p>
      )}
    </Modal>
  );
}
