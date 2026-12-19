import type { Payload } from 'payload'

// The chat's monthly budget (AI → Chat settings). What was spent is summed from the stored
// questions themselves (each one keeps its own cost), so there is no separate counter that
// could drift. Several AI features on one site can share the budget: add their collections here.

/** Start of the current calendar month, UTC */
export function startOfMonthUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

/** USD spent on chat answers this calendar month (UTC) */
export async function monthSpendUsd(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: 'chat-messages',
    where: { createdAt: { greater_than_equal: startOfMonthUtc().toISOString() } },
    select: { costUsd: true },
    pagination: false,
    depth: 0,
  })
  return docs.reduce((total, doc) => total + (doc.costUsd ?? 0), 0)
}
