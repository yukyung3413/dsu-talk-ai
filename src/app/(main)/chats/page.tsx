import { MessageCircle } from "lucide-react";

export default function ChatsEmpty() {
  return (
    <section className="hidden flex-1 flex-col items-center justify-center gap-3 text-slate-400 md:flex">
      <MessageCircle size={44} strokeWidth={1.4} />
      <p className="text-sm">왼쪽에서 채팅방을 선택하거나, 교직원 탭에서 대화를 시작하세요.</p>
    </section>
  );
}
