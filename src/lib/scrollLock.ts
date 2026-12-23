import { useEffect } from 'react'

// قفل تمرير الخلفية لما يبقى فيه لوحة/نافذة مفتوحة — والتمرير يبقى جوه اللوحة بس
let locks = 0

function apply(on: boolean) {
  const b = document.body
  if (on) {
    b.style.overflow = 'hidden'
    b.style.overscrollBehavior = 'contain'
    document.documentElement.style.overscrollBehavior = 'contain'
  } else {
    b.style.overflow = ''
    b.style.overscrollBehavior = ''
    document.documentElement.style.overscrollBehavior = ''
  }
}

export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    locks += 1
    if (locks === 1) apply(true)
    return () => {
      locks = Math.max(0, locks - 1)
      if (locks === 0) apply(false)
    }
  }, [active])
}
