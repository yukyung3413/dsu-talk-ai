"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Pencil, Plug, Search, Trash2, Users } from "lucide-react";
import { useApp } from "@/lib/store";
import { getStaff, deptName } from "@/lib/directory";
import { cn, formatListTime, ymd } from "@/lib/utils";
import type { Post, PostCategory } from "@/types";
import { Avatar, Badge, Button, Modal } from "./ui";

const CATEGORIES: PostCategory[] = ["모집", "질문·노하우", "나눔", "공지"];

/** 모집 상태: 정원·마감일에 따라 자동 */
export function recruitStatus(p: Post): { label: "모집중" | "마감 임박" | "마감"; tone: "green" | "amber" | "slate"; dday?: number } {
  const r = p.recruit!;
  const today = ymd(new Date());
  const dday = Math.round((new Date(r.deadline).getTime() - new Date(today).getTime()) / 86400000);
  if (r.applicantIds.length >= r.capacity || dday < 0) return { label: "마감", tone: "slate", dday };
  if (dday <= 3 || r.applicantIds.length / r.capacity >= 0.8) return { label: "마감 임박", tone: "amber", dday };
  return { label: "모집중", tone: "green", dday };
}

export function Board() {
  const { posts } = useApp();
  const [cat, setCat] = useState<PostCategory | "전체">("모집");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);

  const list = useMemo(
    () =>
      posts
        .filter((p) => cat === "전체" || p.category === cat)
        .filter((p) => !q || p.title.includes(q) || p.body.includes(q))
        .sort((a, b) => {
          // 모집 글은 마감되지 않은 것 먼저
          const ca = a.recruit ? (recruitStatus(a).label === "마감" ? 1 : 0) : 0;
          const cb = b.recruit ? (recruitStatus(b).label === "마감" ? 1 : 0) : 0;
          return ca - cb || b.createdAt.localeCompare(a.createdAt);
        }),
    [posts, cat, q],
  );
  const open = posts.find((p) => p.id === openId);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {(["전체", ...CATEGORIES] as const).map((c) => (
          <button key={c} onClick={() => setCat(c)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", cat === c ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
            {c}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5">
          <Search size={14} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="글 검색" className="w-36 bg-transparent text-sm outline-none" />
        </label>
        <Button onClick={() => setWriting(true)}>
          <Pencil size={14} /> 글쓰기
        </Button>
      </div>

      <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200">
        {list.map((p) => {
          const st = p.recruit ? recruitStatus(p) : null;
          return (
            <li key={p.id}>
              <button onClick={() => setOpenId(p.id)} className={cn("w-full px-4 py-3 text-left hover:bg-slate-50", st?.label === "마감" && "opacity-60")}>
                <div className="flex items-center gap-2">
                  {st ? <Badge tone={st.tone}>{st.label}</Badge> : <Badge>{p.category}</Badge>}
                  <span className="truncate text-[14px] font-semibold">{p.title}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
                  <span>
                    {getStaff(p.authorId)?.name} {getStaff(p.authorId)?.position}
                  </span>
                  {p.recruit && (
                    <>
                      <span className="flex items-center gap-1">
                        <Users size={11} /> {p.recruit.applicantIds.length}/{p.recruit.capacity}명
                      </span>
                      <span>
                        {Number(p.recruit.deadline.slice(5, 7))}/{Number(p.recruit.deadline.slice(8, 10))} 마감{st && st.dday !== undefined && st.dday >= 0 ? ` (D-${st.dday})` : ""}
                      </span>
                      {p.recruit.linkedRoomId && (
                        <span className="flex items-center gap-1 text-brand-600">
                          <MessageCircle size={11} /> 오픈채팅 연결
                        </span>
                      )}
                    </>
                  )}
                  <span className="ml-auto">{formatListTime(p.createdAt)}</span>
                </div>
              </button>
            </li>
          );
        })}
        {!list.length && <li className="py-14 text-center text-sm text-slate-400">글이 없어요. 첫 글을 남겨 보세요.</li>}
      </ul>
      <p className="mt-3 flex items-center gap-1 text-[11px] text-slate-400">
        <Plug size={11} /> 그룹웨어 게시판 연동 예정 · 현재는 시연용 게시판이에요
      </p>

      {open && <PostModal post={open} onClose={() => setOpenId(null)} />}
      <WriteModal open={writing} onClose={() => setWriting(false)} />
    </div>
  );
}

function PostModal({ post, onClose }: { post: Post; onClose: () => void }) {
  const router = useRouter();
  const { currentUserId, applyPost, rooms, updatePost, deletePost } = useApp();
  const me = currentUserId!;
  const author = getStaff(post.authorId);
  const st = post.recruit ? recruitStatus(post) : null;
  const applied = !!post.recruit?.applicantIds.includes(me);
  const room = post.recruit?.linkedRoomId ? rooms.find((r) => r.id === post.recruit!.linkedRoomId) : undefined;
  const [busy, setBusy] = useState(false);
  const mine = post.authorId === me;
  // 작성자 본인: 보기 → 수정 / 삭제 확인
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [capacity, setCapacity] = useState(post.recruit?.capacity ?? 10);
  const [deadline, setDeadline] = useState(post.recruit?.deadline ?? "");
  const [err, setErr] = useState("");

  const save = async () => {
    if (!title.trim() || !body.trim()) return setErr("제목과 내용을 입력하세요.");
    if (post.recruit && capacity < Math.max(2, post.recruit.applicantIds.length)) return setErr(`모집 인원은 ${Math.max(2, post.recruit.applicantIds.length)}명 이상이어야 해요. (이미 신청한 인원 포함)`);
    setBusy(true);
    const ok = await updatePost(post.id, { title: title.trim(), body: body.trim(), ...(post.recruit ? { capacity, deadline } : {}) });
    setBusy(false);
    if (ok) {
      setErr("");
      setMode("view");
    } else setErr("수정하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  };

  if (mode === "edit") {
    return (
      <Modal
        open
        onClose={() => setMode("view")}
        title="글 수정"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMode("view")}>
              취소
            </Button>
            <Button disabled={busy} onClick={save}>
              {busy ? "저장 중…" : "저장"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="제목" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} placeholder="내용" className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
          {post.recruit && (
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
              <label className="text-xs text-slate-500">
                모집 인원
                <input type="number" min={2} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" />
              </label>
              <label className="text-xs text-slate-500">
                마감일
                <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" />
              </label>
            </div>
          )}
          {err && <p className="text-[13px] text-rose-600">{err}</p>}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={post.category}
      footer={
        mode === "delete" ? (
          <>
            <span className="mr-auto text-[13px] text-rose-600">이 글을 삭제할까요? 되돌릴 수 없어요.</span>
            <Button variant="ghost" onClick={() => setMode("view")}>
              취소
            </Button>
            <Button
              className="bg-rose-600 hover:bg-rose-700"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const ok = await deletePost(post.id);
                setBusy(false);
                if (ok) onClose();
                else setMode("view");
              }}
            >
              {busy ? "삭제 중…" : "삭제"}
            </Button>
          </>
        ) : post.recruit ? (
          applied ? (
            room ? (
              <Button onClick={() => router.push(`/chats/${room.id}`)}>
                <MessageCircle size={14} /> 오픈채팅방 가기
              </Button>
            ) : (
              <Button disabled>신청 완료</Button>
            )
          ) : (
            <Button
              disabled={st?.label === "마감" || busy}
              onClick={async () => {
                setBusy(true);
                const roomId = await applyPost(post.id);
                setBusy(false);
                if (roomId) router.push(`/chats/${roomId}`);
              }}
            >
              {st?.label === "마감" ? "모집이 마감됐어요" : busy ? "신청 중…" : room ? "참여 신청하고 오픈채팅 들어가기" : "참여 신청"}
            </Button>
          )
        ) : undefined
      }
    >
      <div className="flex items-center gap-2">
        {st && <Badge tone={st.tone}>{st.label}</Badge>}
        <h3 className="text-[16px] font-semibold">{post.title}</h3>
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
        <Avatar staff={author} size={22} /> {author?.name} · {author && deptName(author.departmentId)} · {formatListTime(post.createdAt)}
        {mine && mode === "view" && (
          <span className="ml-auto flex gap-1">
            <button onClick={() => setMode("edit")} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <Pencil size={12} /> 수정
            </button>
            <button onClick={() => setMode("delete")} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600">
              <Trash2 size={12} /> 삭제
            </button>
          </span>
        )}
      </div>
      <p className="mt-4 text-[14px] leading-relaxed whitespace-pre-wrap text-slate-700">{post.body}</p>
      {post.recruit && (
        <div className="mt-4 rounded-xl bg-slate-50 p-3">
          <div className="flex justify-between text-xs text-slate-500">
            <span>
              모집 인원 <b className="text-slate-800">{post.recruit.applicantIds.length}</b> / {post.recruit.capacity}명
            </span>
            <span>{post.recruit.deadline} 마감</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, (post.recruit.applicantIds.length / post.recruit.capacity) * 100)}%` }} />
          </div>
          {room && <p className="mt-2 text-[11px] text-slate-500">신청하면 &apos;{room.name}&apos; 오픈채팅방에 바로 들어가요.</p>}
        </div>
      )}
    </Modal>
  );
}

function WriteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createPost, createOpenRoom } = useApp();
  const [category, setCategory] = useState<PostCategory>("모집");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [capacity, setCapacity] = useState(10);
  const [deadline, setDeadline] = useState(() => ymd(new Date(Date.now() + 7 * 86400000)));
  const [withRoom, setWithRoom] = useState(true);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!title.trim()) return setErr("제목을 입력하세요.");
    if (!body.trim()) return setErr("내용을 입력하세요.");
    if (category === "모집" && capacity < 2) return setErr("모집 인원은 2명 이상이어야 해요.");
    let linkedRoomId: string | undefined;
    if (category === "모집" && withRoom) linkedRoomId = await createOpenRoom({ name: title.trim(), topic: "기타", description: body.trim().slice(0, 80) });
    await createPost({ category, title: title.trim(), body: body.trim(), recruit: category === "모집" ? { capacity, deadline, applicantIds: [], linkedRoomId } : undefined });
    setTitle("");
    setBody("");
    setErr("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="글쓰기"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button onClick={submit}>올리기</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button key={c} onClick={() => setCategory(c)} className={cn("rounded-full px-3 py-1 text-xs font-medium", category === c ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600")}>
              {c}
            </button>
          ))}
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="제목" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="내용" className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
        {category === "모집" && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">
                모집 인원
                <input type="number" min={2} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" />
              </label>
              <label className="text-xs text-slate-500">
                마감일
                <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={withRoom} onChange={(e) => setWithRoom(e.target.checked)} />
              오픈채팅방도 같이 만들기 (신청한 사람이 바로 들어가요)
            </label>
          </div>
        )}
        {err && <p className="text-[13px] text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}
