import { ChevronDown, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HouseholdMemberUser } from '../../lib/taskLogs'
import { getUserDisplayName } from '../../lib/userDisplay'
import { UserAvatar } from '../UserAvatar'
import { AnchoredPopover } from './AnchoredPopover'

export function AvatarSelector({ members, value, onChange, label, empty, all }: {
  members: HouseholdMemberUser[]
  value: string
  onChange: (value: string) => void
  label: string
  empty: string
  all?: boolean
}) {
  const { t } = useTranslation()
  const name = (member?: HouseholdMemberUser) => getUserDisplayName(member?.expand?.user, t('common.member'))
  const active = members.filter(member => member.active)
  const selected = members.find(member => member.user === value)
  const selectedLabel = value ? name(selected) : empty
  return <AnchoredPopover label={label + ' · ' + selectedLabel} trigger={<>
    {value ? <UserAvatar user={selected?.expand?.user} /> : <Users aria-hidden="true" />}
    <span>{selectedLabel}</span>
    <ChevronDown aria-hidden="true" />
  </>}>{close => <>
    {all && <button type="button" aria-pressed={!value} onClick={() => { onChange(''); close() }}>
      <Users aria-hidden="true" />{empty}
    </button>}
    {active.map(member => <button key={member.user} type="button" aria-label={name(member)} aria-pressed={value === member.user}
      onClick={() => { onChange(member.user); close() }}>
      <UserAvatar user={member.expand?.user} />{name(member)}
    </button>)}
  </>}</AnchoredPopover>
}
