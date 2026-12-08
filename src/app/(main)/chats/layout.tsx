import { ChatList } from "@/components/ChatList";

export default function ChatsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1">
      <ChatList />
      {children}
    </div>
  );
}
