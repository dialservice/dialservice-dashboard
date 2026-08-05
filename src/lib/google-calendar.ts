// src/lib/google-calendar.ts
// 서비스 계정(도메인 전체 위임)으로 Google Calendar API를 호출하는 헬퍼.
// Cloudflare Workers 런타임에서도 동작하도록 WebCrypto만 사용한다.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CAL_API = 'https://www.googleapis.com/calendar/v3';

// 캘린더 ID (환경변수로 덮어쓸 수 있음)
export const CALENDAR_IDS = {
  공용:
    process.env.CALENDAR_ID_MAIN ?? 'woo@dialservice.com',
  미팅:
    process.env.CALENDAR_ID_MEETING ??
    'c_c314bff5bbaed868dc5f9a57f365dac6e6489c046c51067c55c9f99a862abf75@group.calendar.google.com',
} as const;

export type CalendarKey = keyof typeof CALENDAR_IDS; // '공용' | '미팅'

function b64url(data: Uint8Array | string): string {
  const bytes =
    typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const bin = atob(body);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

let cachedToken: { token: string; exp: number } | null = null;

async function getAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token;

  const saEmail = process.env.GOOGLE_SA_EMAIL;
  // Cloudflare 대시보드에 저장할 때 줄바꿈이 \n 문자열로 들어간 경우 복원
  const privateKey = (process.env.GOOGLE_SA_PRIVATE_KEY ?? '').replace(
    /\\n/g,
    '\n',
  );
  const impersonate =
    process.env.GOOGLE_IMPERSONATE_EMAIL ?? 'woo@dialservice.com';

  if (!saEmail || !privateKey) {
    throw new Error(
      '환경변수 GOOGLE_SA_EMAIL / GOOGLE_SA_PRIVATE_KEY가 설정되지 않았습니다.',
    );
  }

  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: saEmail,
      sub: impersonate, // 도메인 전체 위임: 이 사용자 자격으로 동작
      scope: 'https://www.googleapis.com/auth/calendar',
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${claims}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(signingInput),
    ),
  );
  const jwt = `${signingInput}.${b64url(sig)}`;

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`토큰 발급 실패 (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, exp: now + data.expires_in };
  return data.access_token;
}

async function calFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const token = await getAccessToken();
  return fetch(`${CAL_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
}

// ---------- 공개 API ----------

export interface GoogleEventInput {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  eventType: string; // 작업 | 미팅 | 납품 | 기타
  location?: string;
  memo?: string;
  createdBy?: string; // 등록한 직원 (이메일 또는 이름)
  updatedBy?: string; // 마지막 수정한 직원
}

function toGoogleEvent(input: GoogleEventInput) {
  const privateProps: Record<string, string> = { eventType: input.eventType };
  if (input.createdBy) privateProps.createdBy = input.createdBy;
  if (input.updatedBy) privateProps.updatedBy = input.updatedBy;
  return {
    summary: input.title,
    location: input.location || undefined,
    description: input.memo || undefined,
    start: {
      dateTime: `${input.date}T${input.startTime}:00`,
      timeZone: 'Asia/Seoul',
    },
    end: {
      dateTime: `${input.date}T${input.endTime}:00`,
      timeZone: 'Asia/Seoul',
    },
    extendedProperties: { private: privateProps },
  };
}

export function calendarForType(eventType: string): CalendarKey {
  return eventType === '미팅' ? '미팅' : '공용';
}

export async function listEvents(timeMin: string, timeMax: string) {
  const results = await Promise.all(
    (Object.keys(CALENDAR_IDS) as CalendarKey[]).map(async (key) => {
      const params = new URLSearchParams({
        timeMin,
        timeMax,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
        timeZone: 'Asia/Seoul',
      });
      const res = await calFetch(
        `/calendars/${encodeURIComponent(CALENDAR_IDS[key])}/events?${params}`,
      );
      if (!res.ok) {
        throw new Error(
          `일정 조회 실패 [${key}] (${res.status}): ${await res.text()}`,
        );
      }
      const data = (await res.json()) as {
        items: Array<{
          id: string;
          summary?: string;
          location?: string;
          description?: string;
          start?: { dateTime?: string; date?: string };
          end?: { dateTime?: string; date?: string };
          extendedProperties?: {
            private?: { eventType?: string; createdBy?: string; updatedBy?: string };
          };
        }>;
      };
      return data.items.map((ev) => {
        const startRaw = ev.start?.dateTime ?? ev.start?.date ?? '';
        const endRaw = ev.end?.dateTime ?? ev.end?.date ?? '';
        return {
          id: ev.id,
          calendar: key,
          제목: ev.summary ?? '(제목 없음)',
          날짜: startRaw.slice(0, 10),
          시작시간: ev.start?.dateTime ? startRaw.slice(11, 16) : '00:00',
          종료시간: ev.end?.dateTime ? endRaw.slice(11, 16) : '23:59',
          유형:
            ev.extendedProperties?.private?.eventType ??
            (key === '미팅' ? '미팅' : '기타'),
          장소: ev.location ?? '',
          메모: ev.description ?? '',
          등록자: ev.extendedProperties?.private?.createdBy ?? '',
          수정자: ev.extendedProperties?.private?.updatedBy ?? '',
        };
      });
    }),
  );
  return results.flat();
}

export async function createEvent(input: GoogleEventInput) {
  const calKey = calendarForType(input.eventType);
  const res = await calFetch(
    `/calendars/${encodeURIComponent(CALENDAR_IDS[calKey])}/events`,
    { method: 'POST', body: JSON.stringify(toGoogleEvent(input)) },
  );
  if (!res.ok) {
    throw new Error(`일정 생성 실패 (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function updateEvent(
  calKey: CalendarKey,
  eventId: string,
  input: GoogleEventInput,
) {
  const res = await calFetch(
    `/calendars/${encodeURIComponent(CALENDAR_IDS[calKey])}/events/${encodeURIComponent(eventId)}`,
    { method: 'PATCH', body: JSON.stringify(toGoogleEvent(input)) },
  );
  if (!res.ok) {
    throw new Error(`일정 수정 실패 (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function deleteEvent(calKey: CalendarKey, eventId: string) {
  const res = await calFetch(
    `/calendars/${encodeURIComponent(CALENDAR_IDS[calKey])}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 410) {
    throw new Error(`일정 삭제 실패 (${res.status}): ${await res.text()}`);
  }
}
