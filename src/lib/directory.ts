import { departments, staff } from "@/data/mock";
import type { Room, Staff } from "@/types";

const staffMap = new Map(staff.map((s) => [s.id, s]));
const deptMap = new Map(departments.map((d) => [d.id, d]));

export const getStaff = (id: string): Staff | undefined => staffMap.get(id);
export const deptName = (departmentId: string) => deptMap.get(departmentId)?.name ?? "";
export const staffLabel = (s: Staff) => `${s.name} ${s.position} · ${deptName(s.departmentId)}`;

/** 이름·부서·직급 검색 */
export function searchStaff(q: string, excludeId?: string) {
  const query = q.trim().replace(/\s+/g, "");
  return staff.filter((s) => {
    if (s.id === excludeId) return false;
    if (!query) return true;
    const hay = `${s.name}${deptName(s.departmentId)}${s.position}`.replace(/\s+/g, "");
    return hay.includes(query);
  });
}

export function roomTitle(room: Room, me: string) {
  if (room.type === "dm") {
    const other = room.memberIds.find((x) => x !== me);
    return other ? getStaff(other)?.name ?? "알 수 없음" : "나와의 채팅";
  }
  return room.name ?? "채팅방";
}

export function roomPartner(room: Room, me: string) {
  if (room.type !== "dm") return undefined;
  const other = room.memberIds.find((x) => x !== me);
  return other ? getStaff(other) : undefined;
}
