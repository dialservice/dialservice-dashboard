'use client'

// 일정관리 페이지 — Google Calendar 연동 버전
// 유형 '미팅' → 미팅 캘린더 / 작업·납품·기타 → 공용 캘린더

import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Clock, MapPin, RefreshCw } from 'lucide-react'
import Modal from '@/components/ui/modal'

// ============ Types ============
type EventType = '작업' | '미팅' | '납품' | '기타'
type CalendarKey = '공용' | '미팅'

interface ScheduleEvent {
  id: string
  calendar: CalendarKey
  제목: string
  날짜: string
  시작시간: string
  종료시간: string
  유형: EventType
  장소?: string
  메모?: string
  등록자?: string
  수정자?: string
}

const eventTypeColors: Record<EventType, string> = {
  작업: 'bg-blue-100 text-blue-800 border-blue-300',
  미팅: 'bg-green-100 text-green-800 border-green-300',
  납품: 'bg-purple-100 text-purple-800 border-purple-300',
  기타: 'bg-gray-100 text-gray-800 border-gray-300',
}

const eventTypes: EventType[] = ['작업', '미팅', '납품', '기타']

const emptyForm = {
  제목: '',
  날짜: '',
  시작시간: '09:00',
  종료시간: '18:00',
  유형: '작업' as EventType,
  장소: '',
  메모: '',
}

// ============ Main Component ============
export default function SchedulePage() {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [events, setEvents] = useState<ScheduleEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editing, setEditing] = useState<ScheduleEvent | null>(null)
  const [formData, setFormData] = useState({ ...emptyForm })

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const formatDateStr = (y: number, m: number, d: number) =>
    `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  const monthStart = formatDateStr(year, month, 1)
  const monthEnd = formatDateStr(year, month, daysInMonth)

  const fetchEvents = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/calendar?start=${monthStart}&end=${monthEnd}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '일정을 불러오지 못했습니다.')
      setEvents(data.events)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [monthStart, monthEnd])

  useEffect(() => {
    fetchEvents()
  }, [fetchEvents])

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1))
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1))

  const getEventsForDate = (day: number) => {
    const dateStr = formatDateStr(year, month, day)
    return events.filter((e) => e.날짜 === dateStr)
  }

  const handleDateClick = (day: number) => {
    setFormData({ ...emptyForm, 날짜: formatDateStr(year, month, day) })
    setEditing(null)
    setIsModalOpen(true)
  }

  const handleEventClick = (event: ScheduleEvent, e: React.MouseEvent) => {
    e.stopPropagation()
    setFormData({
      제목: event.제목,
      날짜: event.날짜,
      시작시간: event.시작시간,
      종료시간: event.종료시간,
      유형: event.유형,
      장소: event.장소 ?? '',
      메모: event.메모 ?? '',
    })
    setEditing(event)
    setIsModalOpen(true)
  }

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditing(null)
    setFormData({ ...emptyForm })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.제목.trim()) return alert('제목을 입력해주세요.')
    if (!formData.날짜) return alert('날짜를 선택해주세요.')
    setSaving(true)
    try {
      const res = editing
        ? await fetch(`/api/calendar/${editing.id}?cal=${editing.calendar}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...formData, 등록자: editing.등록자 }),
          })
        : await fetch('/api/calendar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData),
          })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '저장에 실패했습니다.')
      closeModal()
      await fetchEvents()
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editing) return
    if (!window.confirm('이 일정을 삭제하시겠습니까?')) return
    setSaving(true)
    try {
      const res = await fetch(`/api/calendar/${editing.id}?cal=${editing.calendar}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '삭제에 실패했습니다.')
      closeModal()
      await fetchEvents()
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const days: (number | null)[] = []
  for (let i = 0; i < firstDay; i++) days.push(null)
  for (let d = 1; d <= daysInMonth; d++) days.push(d)

  const monthNames = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월']
  const weekDays = ['일', '월', '화', '수', '목', '금', '토']

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">일정관리</h1>
          <p className="mt-1 text-gray-600">
            작업 및 미팅 일정을 관리하세요 (구글 캘린더 연동)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchEvents}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 border rounded-lg hover:bg-gray-50 text-gray-600"
            title="새로고침"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              setEditing(null)
              setFormData({
                ...emptyForm,
                날짜: formatDateStr(year, month, new Date().getDate()),
              })
              setIsModalOpen(true)
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            일정 추가
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 text-red-700 border border-red-200 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white rounded-lg shadow">
        <div className="flex items-center justify-between p-4 border-b">
          <button onClick={prevMonth} className="p-2 hover:bg-gray-100 rounded-lg">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-semibold">
            {year}년 {monthNames[month]} {loading && <span className="text-sm text-gray-400">불러오는 중…</span>}
          </h2>
          <button onClick={nextMonth} className="p-2 hover:bg-gray-100 rounded-lg">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-7">
          {weekDays.map((day) => (
            <div
              key={day}
              className={`py-3 text-center text-sm font-medium ${
                day === '일' ? 'text-red-500' : day === '토' ? 'text-blue-500' : 'text-gray-500'
              }`}
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 border-t">
          {days.map((day, idx) => {
            const dayEvents = day ? getEventsForDate(day) : []
            const isToday =
              day === new Date().getDate() &&
              month === new Date().getMonth() &&
              year === new Date().getFullYear()
            const dayOfWeek = idx % 7
            return (
              <div
                key={idx}
                onClick={() => day && handleDateClick(day)}
                className={`min-h-[100px] p-2 border-b border-r cursor-pointer hover:bg-gray-50 ${
                  !day ? 'bg-gray-50' : ''
                }`}
              >
                {day && (
                  <>
                    <div
                      className={`text-sm font-medium mb-1 ${
                        isToday
                          ? 'bg-blue-600 text-white w-6 h-6 rounded-full flex items-center justify-center'
                          : dayOfWeek === 0
                            ? 'text-red-500'
                            : dayOfWeek === 6
                              ? 'text-blue-500'
                              : 'text-gray-900'
                      }`}
                    >
                      {day}
                    </div>
                    <div className="space-y-1">
                      {dayEvents.slice(0, 3).map((event) => (
                        <div
                          key={`${event.calendar}-${event.id}`}
                          onClick={(e) => handleEventClick(event, e)}
                          className={`text-xs px-1 py-0.5 rounded border truncate ${eventTypeColors[event.유형]}`}
                        >
                          {event.제목}
                        </div>
                      ))}
                      {dayEvents.length > 3 && (
                        <div className="text-xs text-gray-500">
                          +{dayEvents.length - 3}개 더보기
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-4">
        <h3 className="font-semibold text-gray-900 mb-3">이번 달 일정</h3>
        <div className="space-y-2">
          {[...events]
            .sort((a, b) => (a.날짜 + a.시작시간).localeCompare(b.날짜 + b.시작시간))
            .map((event) => (
              <div
                key={`${event.calendar}-${event.id}`}
                onClick={(e) => handleEventClick(event, e)}
                className={`flex items-center gap-4 p-3 rounded-lg border cursor-pointer hover:bg-gray-50 ${eventTypeColors[event.유형]}`}
              >
                <div className="flex-1">
                  <div className="font-medium">{event.제목}</div>
                  <div className="flex items-center gap-4 text-sm opacity-75 mt-1">
                    <span>{new Date(event.날짜 + 'T00:00:00').toLocaleDateString('ko-KR')}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {event.시작시간} - {event.종료시간}
                    </span>
                    {event.장소 && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {event.장소}
                      </span>
                    )}
                    {event.등록자 && <span>등록: {event.등록자}</span>}
                  </div>
                </div>
                <span className="text-xs px-2 py-1 rounded bg-white bg-opacity-50">
                  {event.유형}
                </span>
              </div>
            ))}
          {!loading && events.length === 0 && (
            <div className="text-sm text-gray-500 py-4 text-center">
              이번 달 일정이 없습니다.
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editing ? '일정 수정' : '새 일정'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              제목 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="제목"
              value={formData.제목}
              onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                날짜 <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                name="날짜"
                value={formData.날짜}
                onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">유형</label>
              <select
                name="유형"
                value={formData.유형}
                onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg"
              >
                {eventTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-400">
                미팅은 미팅 캘린더, 나머지는 공용 캘린더에 저장돼요
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">시작시간</label>
              <input
                type="time"
                name="시작시간"
                value={formData.시작시간}
                onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">종료시간</label>
              <input
                type="time"
                name="종료시간"
                value={formData.종료시간}
                onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">장소</label>
            <input
              type="text"
              name="장소"
              value={formData.장소}
              onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">메모</label>
            <textarea
              name="메모"
              value={formData.메모}
              onChange={handleChange}
              rows={3}
              className="w-full px-3 py-2 border rounded-lg"
            />
          </div>
          {editing && (editing.등록자 || editing.수정자) && (
            <p className="text-xs text-gray-400">
              {editing.등록자 && <>등록: {editing.등록자}</>}
              {editing.수정자 && <> · 마지막 수정: {editing.수정자}</>}
            </p>
          )}
          <div className="flex justify-between pt-4 border-t">
            {editing && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
              >
                삭제
              </button>
            )}
            <div className="flex gap-3 ml-auto">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 border rounded-lg hover:bg-gray-50"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? '저장 중…' : editing ? '수정' : '추가'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}
