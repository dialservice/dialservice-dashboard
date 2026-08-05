// src/app/api/calendar/route.ts
// GET  /api/calendar?start=2026-08-01&end=2026-08-31  → 두 캘린더(공용·미팅) 일정 목록
// POST /api/calendar                                   → 일정 생성 (유형이 '미팅'이면 미팅 캘린더로)

import { NextRequest, NextResponse } from 'next/server';
import { listEvents, createEvent } from '@/lib/google-calendar';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const start = searchParams.get('start');
    const end = searchParams.get('end');
    if (!start || !end) {
      return NextResponse.json(
        { error: 'start, end 파라미터가 필요합니다 (YYYY-MM-DD).' },
        { status: 400 },
      );
    }
    const events = await listEvents(
      `${start}T00:00:00+09:00`,
      `${end}T23:59:59+09:00`,
    );
    return NextResponse.json({ events });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { 제목, 날짜, 시작시간, 종료시간, 유형, 장소, 메모 } = body ?? {};
    if (!제목 || !날짜) {
      return NextResponse.json(
        { error: '제목과 날짜는 필수입니다.' },
        { status: 400 },
      );
    }
    const created = await createEvent({
      title: 제목,
      date: 날짜,
      startTime: 시작시간 || '09:00',
      endTime: 종료시간 || '18:00',
      eventType: 유형 || '기타',
      location: 장소,
      memo: 메모,
    });
    return NextResponse.json({ ok: true, id: created.id });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
