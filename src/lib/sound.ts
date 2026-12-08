"use client";

/**
 * 알림음 (오디오 파일 없이 브라우저 Web Audio로 생성)
 *
 * 브라우저는 사용자가 페이지를 한 번도 클릭/입력하지 않았으면 소리를 막습니다(자동재생 정책).
 * 그래서 첫 클릭·키 입력 때 오디오를 미리 깨워 두고, 그 뒤부터 알림이 오면 소리가 납니다.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

// 첫 사용자 동작에서 오디오 잠금 해제
if (typeof window !== "undefined") {
  const unlock = () => {
    getCtx()
      ?.resume()
      .catch(() => {});
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

function tone(c: AudioContext, freq: number, start: number, dur: number, volume: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

let lastPlayed = 0;

/** 일반: 짧은 두 음 / 중요: 세 음으로 조금 더 길게. 연달아 와도 0.8초에 한 번만 울림 */
export function playNotificationSound(kind: "normal" | "important" = "normal") {
  const c = getCtx();
  if (!c) return;
  const nowMs = Date.now();
  if (nowMs - lastPlayed < 800) return;
  lastPlayed = nowMs;
  if (c.state === "suspended") c.resume().catch(() => {});
  const t = c.currentTime + 0.01;
  if (kind === "important") {
    tone(c, 880, t, 0.16, 0.22);
    tone(c, 1175, t + 0.15, 0.16, 0.22);
    tone(c, 1568, t + 0.3, 0.28, 0.22);
  } else {
    tone(c, 988, t, 0.14, 0.18);
    tone(c, 1319, t + 0.12, 0.24, 0.18);
  }
}
