import { ChatOpenAI } from "@langchain/openai";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { SystemMessage } from "@langchain/core/messages";
import { JsonOutputParser } from "@langchain/core/output_parsers";

// LangChain chat model that talks to YOUR gateway (OpenAI-compatible). Fallback + rate limits live there.
export const chatModel = (route: string) => new ChatOpenAI({
  model: route, temperature: 0.1, maxRetries: 1,
  apiKey: process.env.GATEWAY_KEY, configuration: { baseURL: process.env.GATEWAY_URL },
  modelKwargs: { response_format: { type: "json_object" } },
});

// LCEL chain: prompt | model | JSON parser. (SystemMessage is used as-is, so braces in the prompt are safe.)
export const jsonChain = <T extends Record<string, any>>(route: string, system: string) =>
  ChatPromptTemplate.fromMessages([new SystemMessage(system), ["human", "{input}"]])
    .pipe(chatModel(route)).pipe(new JsonOutputParser<T>());
