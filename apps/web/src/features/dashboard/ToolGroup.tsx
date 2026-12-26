import type { ReactNode } from 'react'

/** A header's tools in one box: a border round them and between each and the next, in the panels' light wood */
export default function ToolGroup({ children }: { children: ReactNode }) {
  return <span className="flex shrink-0 items-stretch divide-x-2 divide-[#8a6a4c] border-2 border-[#8a6a4c] [&>*]:flex [&>*]:items-center [&>*]:justify-center">{children}</span>
}
