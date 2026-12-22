import { useState } from 'react'
import { BadgeIcon } from '@/components/BadgeIcon'
import { EffortBar, effortToNumber } from '@/components/EffortBar'
import { Modal } from '@/components/Modal'
import { KBC } from '@/constants/theme'
import { BADGE_GROUPS } from '@/services/boulders'
import { updateClimb, type PersonalClimb } from '@/services/climblog'

function toDateInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Ported from mobile@1cdfada/app/(tabs)/climblog.tsx's LogClimbModal, now for
// editing a logged climb only: climbs are logged from a boulder in the Boulders
// tab (BoulderLogModal). Location, area, established grade, stars and photo
// went with the log-anywhere features. Date is a native <input type="date">.
export function LogClimbModal({
  climb,
  onClose,
  onSaved,
}: {
  climb: PersonalClimb
  onClose: () => void
  onSaved: (climb: PersonalClimb) => void
}) {
  const [logDate, setLogDate] = useState(() => toDateInputValue(new Date(climb.timestamp)))
  const [climbName, setClimbName] = useState(climb.name)
  const [type, setType] = useState<'ascent' | 'attempt'>(climb.type)
  const [effort, setEffort] = useState<number | null>(effortToNumber(climb.effort))
  const [attempts, setAttempts] = useState(climb.attempts ? String(climb.attempts) : '1')
  const [project, setProject] = useState(climb.project)
  const [badges, setBadges] = useState<string[]>(climb.badges)
  const [badgesOpen, setBadgesOpen] = useState(false)
  const [comment, setComment] = useState(climb.comment)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    setError(null)
    if (!climbName.trim()) return setError('Please enter a climb name')
    setSaving(true)
    try {
      const timestamp = new Date(climb.timestamp)
      const [y, m, d] = logDate.split('-').map(Number)
      timestamp.setFullYear(y, m - 1, d)
      const updates = {
        timestamp: timestamp.toISOString(),
        name: climbName.trim(),
        effort: effort ?? '',
        attempts: Math.min(99, Math.max(1, parseInt(attempts || '1', 10) || 1)),
        type,
        project,
        badges,
        comment: comment.trim(),
      }
      await updateClimb(climb.id, updates)
      onSaved({ ...climb, ...updates })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-black">Edit Climb</h2>
        <button type="button" onClick={onClose} className="text-lg text-neutral-400">
          ✕
        </button>
      </div>

      <div className="max-h-[75svh] space-y-3 overflow-y-auto">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setType('ascent')}
            className="flex-1 rounded-xl border p-3 text-sm font-bold"
            style={type === 'ascent' ? { background: KBC.green, borderColor: KBC.green, color: '#fff' } : { borderColor: '#ddd', color: '#666' }}
          >
            ✓ Sent
          </button>
          <button
            type="button"
            onClick={() => setType('attempt')}
            className="flex-1 rounded-xl border p-3 text-sm font-bold"
            style={type === 'attempt' ? { background: KBC.orange, borderColor: KBC.orange, color: '#fff' } : { borderColor: '#ddd', color: '#666' }}
          >
            △ Attempted
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-neutral-600">Number of attempts:</span>
          <input
            className="kbc-input w-16"
            value={attempts}
            onChange={(e) => {
              const n = e.target.value.replace(/[^0-9]/g, '')
              if (n === '' || (parseInt(n, 10) >= 1 && parseInt(n, 10) <= 99)) setAttempts(n)
            }}
            inputMode="numeric"
            maxLength={2}
          />
        </div>

        <Field label="Date">
          <input type="date" className="kbc-input" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
        </Field>

        <Field label="Climb Name">
          <input className="kbc-input" value={climbName} onChange={(e) => setClimbName(e.target.value)} placeholder="Name or description" />
        </Field>

        <Field label="Effort">
          <EffortBar value={effort} onChange={setEffort} />
        </Field>

        <label className="flex items-start gap-3">
          <input type="checkbox" checked={project} onChange={(e) => setProject(e.target.checked)} className="mt-0.5 size-5" style={{ accentColor: KBC.pink }} />
          <span>
            <span className="block text-sm font-bold text-black">Project</span>
            <span className="block text-xs text-neutral-500">Still working on it</span>
          </span>
        </label>

        <div>
          <button type="button" onClick={() => setBadgesOpen((o) => !o)} className="flex w-full items-center justify-between">
            <p className="text-[11px] font-bold tracking-wide text-neutral-400 uppercase">Badges{badges.length > 0 ? ` (${badges.length} selected)` : ''}</p>
            <span className="text-xs font-semibold" style={{ color: KBC.pink }}>
              {badgesOpen ? '▲ Collapse' : '▼ Expand'}
            </span>
          </button>
          {badgesOpen &&
            BADGE_GROUPS.map((group) => (
              <div key={group.title} className="mt-2">
                <p className="mb-1 text-[11px] font-bold text-neutral-400 uppercase">{group.title}</p>
                <div className="flex flex-wrap gap-1">
                  {group.badges.map((badge) => {
                    const on = badges.includes(badge)
                    return (
                      <BadgeIcon
                        key={badge}
                        label={badge}
                        selected={on}
                        size="sm"
                        compact
                        onPress={() => setBadges((prev) => (on ? prev.filter((b) => b !== badge) : [...prev, badge]))}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
        </div>

        <Field label="Notes">
          <textarea className="kbc-input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Personal notes about this climb…" rows={2} />
        </Field>

        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="w-full rounded-xl p-3 text-sm font-bold text-white disabled:opacity-60"
          style={{ background: KBC.black }}
        >
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-bold tracking-wide text-neutral-400 uppercase">{label}</p>
      {children}
    </div>
  )
}
