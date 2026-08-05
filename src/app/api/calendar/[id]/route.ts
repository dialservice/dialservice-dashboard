// src/app/api/calendar/[id]/route.ts
// PATCH  /api/calendar/:id?cal=공용|미팅  → 일정 수정 (유형 변경으로 캘린더가 바뀌면 이동 처리)
// DELETE /api/calendar/:id?cal=공용|미팅  → 일정 삭제

import { NextRequest, NextResponse } from 'next/server';
import {
  updateEvent,
  deleteEvent,
  createEvent,
  calendarForType,
  type CalendarKey,
} from '@/lib/google-calendar';

function calParam(req: NextRequest): CalendarKey {
  const cal = new URL(req.url).searchParams.get('cal');
  return cal === '미팅' ? '미팅' : '공용';
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const fromCal = calParam(req);
    const body = await req.json();
    const input = {
      title: body.제목,
      date: body.날짜,
      startTime: body.시작시간 || '09:00',
      endTime: body.종료시간 || '18:00',
      eventType: body.유형 || '기타',
      location: body.장소,
      memo: body.메모,
    };
    const toCal = calendarForType(input.eventType);

    if (toCal === fromCal) {
      await updateEvent(fromCal, id, input);
      return NextResponse.json({ ok: true, id, calendar: toCal });
    }
    // 유형 변경으로 캘린더가 달라짐 → 기존 삭제 후 새로 생성
    const created = await createEvent(input);
    await deleteEvent(fromCal, id);
    return NextResponse.json({ ok: true, id: created.id, calendar: toCal });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    await deleteEvent(calParam(req), id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
