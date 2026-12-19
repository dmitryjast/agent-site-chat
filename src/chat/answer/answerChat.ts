import { generateText } from 'ai'
import { prepareChat, type ChatAnswer, type ChatAnswerInput, type ChatConfig } from './session'

/** The whole answer at once: for scripts and evals (the site streams, see streamChat) */
export async function answerChat(input: ChatAnswerInput, config: ChatConfig): Promise<ChatAnswer> {
  const { options, finish } = prepareChat(input, config)
  const { text, steps, totalUsage } = await generateText(options)
  return finish(text, steps.length, totalUsage)
}
