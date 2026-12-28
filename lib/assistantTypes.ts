export interface AssistantMetric {
    label: string
    value: string
    tone?: 'blue' | 'emerald' | 'rose' | 'amber' | 'indigo' | 'slate'
}

export interface AssistantTableRow {
    col1: string
    col2: string
    col3?: string
}

export interface AssistantResponsePayload {
    intent: string
    title: string
    summary: string
    metrics: AssistantMetric[]
    tableHeaders?: [string, string, string?]
    tableRows?: AssistantTableRow[]
    actions: Array<{ label: string; href: string }>
    suggestions: string[]
    generatedAt: string
}
