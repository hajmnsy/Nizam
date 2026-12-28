'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import {
    Sparkles,
    X,
    Send,
    Loader2,
    ArrowLeft,
    Copy,
    Check,
    RotateCcw
} from 'lucide-react'
import type { AssistantResponsePayload } from '@/lib/assistantTypes'

interface ChatTurn {
    id: string
    role: 'user' | 'assistant'
    text?: string
    payload?: AssistantResponsePayload
}

const QUICK_PROMPTS = [
    'ملخص وضع الشركة الآن',
    'صافي الربح والسيولة',
    'أعلى العملاء مديونية',
    'النواقص والمخزون الحرج',
    'إقرار الضريبة والزكاة',
    'الموازنات والتجاوزات',
    'حالة العقود والفرص',
    'التراخيص القريبة من الانتهاء'
]

const TONE_CLASSES: Record<string, string> = {
    blue: 'bg-blue-50/80 border-blue-200 text-blue-950',
    emerald: 'bg-emerald-50/80 border-emerald-200 text-emerald-950',
    rose: 'bg-rose-50/80 border-rose-200 text-rose-950',
    amber: 'bg-amber-50/80 border-amber-200 text-amber-950',
    indigo: 'bg-indigo-50/80 border-indigo-200 text-indigo-950',
    slate: 'bg-slate-50 border-slate-200 text-slate-900'
}

export default function MizanAssistantDrawer({
    open,
    onClose
}: {
    open: boolean
    onClose: () => void
}) {
    const [turns, setTurns] = useState<ChatTurn[]>([])
    const [input, setInput] = useState('')
    const [loading, setLoading] = useState(false)
    const [copiedId, setCopiedId] = useState<string | null>(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (open) {
            setTimeout(() => inputRef.current?.focus(), 100)
        }
    }, [open])

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight
        }
    }, [turns, loading])

    const ask = async (queryText: string) => {
        const clean = queryText.trim()
        if (!clean || loading) return

        const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text: clean }
        setTurns(prev => [...prev, userTurn])
        setInput('')
        setLoading(true)

        try {
            const res = await fetch('/api/assistant/query', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: clean })
            })
            const data = await res.json()
            if (res.ok) {
                setTurns(prev => [...prev, { id: `a-${Date.now()}`, role: 'assistant', payload: data }])
            } else {
                setTurns(prev => [
                    ...prev,
                    { id: `e-${Date.now()}`, role: 'assistant', text: data.error || 'تعذر تنفيذ الاستعلام الآن.' }
                ])
            }
        } catch {
            setTurns(prev => [...prev, { id: `e-${Date.now()}`, role: 'assistant', text: 'تعذر الاتصال بمحرك البيانات.' }])
        } finally {
            setLoading(false)
        }
    }

    const handleCopy = (turn: ChatTurn) => {
        if (!turn.payload) return
        const lines = [
            turn.payload.title,
            turn.payload.summary,
            ...turn.payload.metrics.map(m => `- ${m.label}: ${m.value}`)
        ]
        navigator.clipboard?.writeText(lines.join('\n')).catch(() => {})
        setCopiedId(turn.id)
        setTimeout(() => setCopiedId(null), 1500)
    }

    if (!open) return null

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" dir="rtl">
            <div className="fixed inset-0" onClick={onClose} />
            <aside className="relative z-10 w-full max-w-[460px] h-full bg-white shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
                {/* Drawer Header */}
                <div className="shrink-0 px-4 py-3 bg-gradient-to-l from-slate-900 via-indigo-950 to-blue-950 text-white flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center">
                            <Sparkles className="w-4 h-4 text-amber-300" />
                        </div>
                        <div>
                            <h2 className="text-sm font-black leading-tight">المستشار التنفيذي الذكي (Mizan CFO)</h2>
                            <p className="text-[10.5px] text-indigo-200">
                                إجابات فورية بالأرقام الحية من منظومات ERP الـ 12 • معزول 100%
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        {turns.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setTurns([])}
                                className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-200 hover:text-white"
                                title="محادثة جديدة"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-200 hover:text-white"
                            aria-label="إغلاق المستشار الذكي"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Conversation Body */}
                <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-[#f6f8fa]">
                    {turns.length === 0 ? (
                        <div className="space-y-3 pt-2">
                            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-1.5 shadow-2xs">
                                <div className="text-xs font-black text-slate-900">أهلاً بك في المستشار المالي والتنفيذي 👋</div>
                                <p className="text-[11.5px] text-slate-600 leading-relaxed">
                                    اسألني بالعربية عن الأرباح، السيولة والبنوك، ديون العملاء، نواقص المخزون، الضريبة والزكاة، الموازنات، العقود، أو التراخيص القريبة من الانتهاء — وسأجيبك فوراً بالأرقام الحية من قاعدة بيانات منشأتك.
                                </p>
                            </div>

                            <div className="space-y-1.5">
                                <div className="text-[11px] font-bold text-slate-500 px-1">استعلامات تنفيذية سريعة (اضغط للتشغيل الفوري):</div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    {QUICK_PROMPTS.map(prompt => (
                                        <button
                                            key={prompt}
                                            type="button"
                                            onClick={() => ask(prompt)}
                                            className="p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-right text-[11.5px] font-bold text-slate-800 transition-all shadow-2xs"
                                        >
                                            {prompt}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    ) : (
                        turns.map(turn =>
                            turn.role === 'user' ? (
                                <div key={turn.id} className="flex justify-start">
                                    <div className="max-w-[85%] px-3 py-2 rounded-2xl rounded-tr-sm bg-blue-700 text-white text-xs font-bold shadow-xs">
                                        {turn.text}
                                    </div>
                                </div>
                            ) : turn.payload ? (
                                <div key={turn.id} className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 shadow-xs">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="text-xs font-black text-slate-950">{turn.payload.title}</div>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(turn)}
                                            className="p-1 rounded-md text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 shrink-0"
                                            title="نسخ التقرير"
                                        >
                                            {copiedId === turn.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                        </button>
                                    </div>

                                    <p className="text-[11.5px] text-slate-700 leading-relaxed">{turn.payload.summary}</p>

                                    {/* Live Metrics Grid */}
                                    {turn.payload.metrics?.length > 0 && (
                                        <div className="grid grid-cols-2 gap-1.5">
                                            {turn.payload.metrics.map((m, idx) => (
                                                <div
                                                    key={idx}
                                                    className={`px-2.5 py-1.5 rounded-xl border ${TONE_CLASSES[m.tone || 'slate']}`}
                                                >
                                                    <div className="text-[10px] opacity-75 font-bold">{m.label}</div>
                                                    <div className="text-xs font-black font-mono mt-0.5">{m.value}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* Mini Live Data Table */}
                                    {turn.payload.tableRows && turn.payload.tableRows.length > 0 && (
                                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                                            <table className="w-full text-right text-[10.5px]">
                                                {turn.payload.tableHeaders && (
                                                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                                        <tr>
                                                            <th className="py-1.5 px-2 font-bold">{turn.payload.tableHeaders[0]}</th>
                                                            <th className="py-1.5 px-2 font-bold text-center">{turn.payload.tableHeaders[1]}</th>
                                                            {turn.payload.tableHeaders[2] && (
                                                                <th className="py-1.5 px-2 font-bold text-center">{turn.payload.tableHeaders[2]}</th>
                                                            )}
                                                        </tr>
                                                    </thead>
                                                )}
                                                <tbody className="divide-y divide-slate-100">
                                                    {turn.payload.tableRows.map((row, rIdx) => (
                                                        <tr key={rIdx}>
                                                            <td className="py-1.5 px-2 font-bold text-slate-800">{row.col1}</td>
                                                            <td className="py-1.5 px-2 text-center font-mono font-black text-slate-900 whitespace-nowrap">{row.col2}</td>
                                                            {row.col3 !== undefined && (
                                                                <td className="py-1.5 px-2 text-center font-bold text-slate-500 whitespace-nowrap">{row.col3}</td>
                                                            )}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}

                                    {/* Action Links */}
                                    {turn.payload.actions?.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                                            {turn.payload.actions.map((act, aIdx) => (
                                                <Link
                                                    key={aIdx}
                                                    href={act.href}
                                                    onClick={onClose}
                                                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors"
                                                >
                                                    <span>{act.label}</span>
                                                    <ArrowLeft className="w-3 h-3" />
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div key={turn.id} className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 font-bold">
                                    {turn.text}
                                </div>
                            )
                        )
                    )}

                    {loading && (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-500 w-fit">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                            <span>جاري الاستعلام الحي من قواعد بيانات المنظومة...</span>
                        </div>
                    )}
                </div>

                {/* Quick Follow-Up Chips when conversation started */}
                {turns.length > 0 && (
                    <div className="shrink-0 px-3 py-1.5 bg-white border-t border-slate-100 flex items-center gap-1 overflow-x-auto">
                        {QUICK_PROMPTS.slice(0, 5).map(p => (
                            <button
                                key={p}
                                type="button"
                                onClick={() => ask(p)}
                                className="shrink-0 px-2 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 text-[10px] font-bold transition-colors"
                            >
                                {p}
                            </button>
                        ))}
                    </div>
                )}

                {/* Input Bar */}
                <form
                    onSubmit={e => {
                        e.preventDefault()
                        ask(input)
                    }}
                    className="shrink-0 p-3 bg-white border-t border-slate-200 flex items-center gap-2"
                >
                    <input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        placeholder="اسأل عن الأرباح، السيولة، الديون، الضرائب، العقود..."
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 text-xs font-bold outline-none"
                    />
                    <button
                        type="submit"
                        disabled={loading || !input.trim()}
                        className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                    >
                        <Send className="w-3.5 h-3.5" />
                        <span>إرسال</span>
                    </button>
                </form>
            </aside>
        </div>
    )
}
