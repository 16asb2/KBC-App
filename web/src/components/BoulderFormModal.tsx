import { useState } from 'react'
import { BadgeChecklist } from '@/components/BadgeChecklist'
import { GradeBar } from '@/components/GradeBar'
import { Modal } from '@/components/Modal'
import { WallButtons } from '@/components/WallButtons'
import { KBC } from '@/constants/theme'
import { boulderNumberError } from '@/domain/boulderNumber'
import { gradeIndexFromPosition } from '@/domain/gradeVote'
import {
  GRADES,
  GRADE_COLORS,
  GRADE_TEXT,
  createBoulder,
  isBoulderNumberTaken,
  removeBoulder,
  setGradeVote,
  updateBoulder,
  type Boulder,
} from '@/services/boulders'

export type BoulderFormMode = { type: 'add'; seasonId: string; nextNumber: number } | { type: 'edit'; boulder: Boulder }

// Ported from mobile@1cdfada/app/(tabs)/boulders.tsx's BoulderFormModal, then cut
// down: the floor-plan map, the photo and list icon, the tape-colour list and
// the badge icon grid are gone, for a row of wall buttons, a plain text box and
// a badge checklist. Pictures were the heaviest thing the Boulders tab loaded.
export function BoulderFormModal({
  mode,
  onClose,
  onSaved,
  userUid,
  canRemove,
  existingNumbers,
}: {
  mode: BoulderFormMode
  onClose: () => void
  onSaved: (updated?: Boulder) => void
  userUid: string
  canRemove: boolean
  existingNumbers: number[]
}) {
  const isEdit = mode.type === 'edit'
  const b = isEdit ? mode.boulder : null

  const [name, setName] = useState(b?.name ?? '')
  const [boulderNumber, setBoulderNumber] = useState(String(isEdit ? (b?.number ?? 1) : (mode as { type: 'add'; nextNumber: number }).nextNumber))
  const [tapeColor, setTapeColor] = useState(b?.tapeColor ?? '')
  // Blank by default: whoever adds a boulder is often not who set it.
  const [setter, setSetter] = useState(b?.setter ?? '')
  const [locations, setLocations] = useState<string[]>(b?.locations ?? [])
  const [gradeIdx, setGradeIdx] = useState<number | null>(b?.setterGradeVote ?? null)
  const [selectedBadges, setSelectedBadges] = useState<string[]>(b?.setterBadges ?? [])
  const [localGradeVotes, setLocalGradeVotes] = useState<Record<string, number>>(b?.gradeVotes ?? {})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // One wall per boulder: picking a wall replaces the last, and picking it
  // again clears it. Boulders saved with two before this keep them until edited.
  function toggleLocation(loc: string) {
    setLocations((prev) => (prev.includes(loc) ? [] : [loc]))
  }

  async function handleDeleteVote(isSetterVote: boolean, voteUid?: string) {
    if (!b || !canRemove) return
    if (!window.confirm('Remove this grade vote?')) return
    try {
      if (isSetterVote) {
        await updateBoulder(b.id, { setterGradeVote: null })
        setGradeIdx(null)
      } else if (voteUid) {
        const updated = { ...localGradeVotes }
        delete updated[voteUid]
        await setGradeVote(b.id, voteUid, null)
        setLocalGradeVotes(updated)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  async function handleSave() {
    setError(null)
    const tape = tapeColor.trim()
    if (!tape) return setError('Please enter a tape color.')
    const ownNumber = b?.number ?? null
    const numberError = boulderNumberError(boulderNumber, existingNumbers, ownNumber)
    if (numberError) return setError(numberError)
    const parsedNumber = parseInt(boulderNumber.trim(), 10)
    const seasonId = isEdit ? (b?.seasonId ?? '') : (mode as { seasonId: string }).seasonId

    setSaving(true)
    try {
      // The list this screen was given is as old as the screen. Someone else
      // may have added a boulder since, so ask again just before saving.
      if (parsedNumber !== ownNumber && (await isBoulderNumberTaken(seasonId, parsedNumber, b?.id))) {
        setError(`Boulder #${parsedNumber} already exists this season. Choose a different number.`)
        return
      }
      const now = new Date().toISOString()
      if (isEdit && b) {
        await updateBoulder(b.id, { name, number: parsedNumber, tapeColor: tape, setter, locations, setterGradeVote: gradeIdx, setterBadges: selectedBadges, updatedAt: now })
        onSaved({ ...b, name, number: parsedNumber, tapeColor: tape, setter, locations, setterGradeVote: gradeIdx ?? null, setterBadges: selectedBadges, gradeVotes: localGradeVotes, updatedAt: now })
      } else if (mode.type === 'add') {
        await createBoulder({
          seasonId: mode.seasonId,
          number: parsedNumber,
          name,
          tapeColor: tape,
          setter,
          setterEmail: '',
          createdByUid: userUid,
          createdAt: now,
          updatedAt: now,
          locations,
          removed: false,
          likes: [],
          setterGradeVote: gradeIdx,
          setterBadges: selectedBadges,
          gradeVotes: {},
        })
        onSaved()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRemove() {
    if (!isEdit || !b) return
    if (!window.confirm(`Remove boulder #${b.number}? This cannot be undone.`)) return
    setSaving(true)
    try {
      await removeBoulder(b.id)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  const title = isEdit ? `Boulder #${b?.number ?? ''}` : 'Add Boulder'

  const voteRows = (() => {
    type VoteRow = { label: string; grade: number; isSetterVote: boolean; uid?: string }
    const rows: VoteRow[] = []
    if (gradeIdx !== null && gradeIdx !== undefined) rows.push({ label: 'Setter (initial)', grade: gradeIdx, isSetterVote: true })
    for (const [voteUid, grade] of Object.entries(localGradeVotes)) {
      rows.push({ label: voteUid === userUid ? 'You' : `Member …${voteUid.slice(-6)}`, grade, isSetterVote: false, uid: voteUid })
    }
    return rows
  })()

  return (
    <Modal onClose={onClose}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-black">{title}</h2>
        <button type="button" onClick={onClose} className="text-lg text-neutral-400">
          ✕
        </button>
      </div>

      <div className="max-h-[75svh] space-y-3 overflow-y-auto">
        <Field label="Boulder Number">
          <input className="kbc-input" value={boulderNumber} onChange={(e) => setBoulderNumber(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="e.g. 42" />
        </Field>

        <Field label="Name (optional)">
          <input className="kbc-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. The Crimper" maxLength={100} />
        </Field>

        <Field label="Tape Color *">
          <input className="kbc-input" value={tapeColor} onChange={(e) => setTapeColor(e.target.value)} placeholder="e.g. Orange" maxLength={40} />
        </Field>

        <Field label="Setter (optional)">
          <input className="kbc-input" value={setter} onChange={(e) => setSetter(e.target.value)} placeholder="Leave blank for Unknown setter" maxLength={100} />
        </Field>

        <Field label="Location">
          <WallButtons selected={locations} onToggle={toggleLocation} />
        </Field>

        <Field label="Setter Grade">
          <GradeBar votes={gradeIdx !== null ? { [userUid]: gradeIdx } : {}} userUid={userUid} onVote={(g) => setGradeIdx(g < 0 ? null : g)} interactive />
        </Field>

        {isEdit && voteRows.length > 0 && (
          <Field label={`Grade Votes (${voteRows.length})`}>
            <div className="overflow-hidden rounded-lg border border-neutral-100">
              {voteRows.map((row, i) => {
                // The band this vote's position falls in. Votes are analog, so
                // rounding would name the nearest band *boundary* rather than
                // the colour the voter was pointing at.
                const idx = gradeIndexFromPosition(row.grade)
                return (
                  <div key={i} className={`flex items-center gap-2.5 px-3 py-2 ${i % 2 === 0 ? 'bg-white' : 'bg-neutral-50'}`}>
                    <span className="flex-1 text-sm text-neutral-600">{row.label}</span>
                    <span className="rounded px-2.5 py-0.5 text-xs font-bold" style={{ background: GRADE_COLORS[idx], color: GRADE_TEXT[idx] }}>
                      {GRADES[idx]}
                    </span>
                    {canRemove && (
                      <button type="button" onClick={() => void handleDeleteVote(row.isSetterVote, row.uid)} className="font-bold text-red-500">
                        ✕
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </Field>
        )}

        <Field label={`Setter Badges${selectedBadges.length > 0 ? ` · ${selectedBadges.length} selected` : ''}`}>
          <BadgeChecklist selected={selectedBadges} onChange={setSelectedBadges} />
        </Field>

        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="w-full rounded-xl p-3 text-sm font-bold text-white disabled:opacity-60"
          style={{ background: KBC.black }}
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Boulder'}
        </button>

        {isEdit && canRemove && (
          <button type="button" onClick={() => void handleRemove()} disabled={saving} className="w-full rounded-xl border border-red-200 p-3 text-sm font-bold text-red-600">
            Remove Boulder
          </button>
        )}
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
