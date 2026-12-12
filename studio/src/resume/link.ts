import type { Group, Mesh } from 'three'

/** The paper stack on the desk, registered by the desk when it is built. */
export const resumeLink = {
  desk: null as null | { group: Group; sheet: Mesh; flutter: { value: number } },
}
