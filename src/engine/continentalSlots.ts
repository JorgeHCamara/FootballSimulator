export const slots: Record<string, number[]> = {
  PL: [4,2,1], PD: [4,2,1], BL1: [4,2,1], SA: [4,2,1], FL1: [3,2,1],
  PPL: [2,1,2], DED: [2,1,2], BPL: [2,1,2], SPFL: [1,1,2],
  TSL: [1,1,2], GSL: [1,1,2], ABL: [1,1,2],
  BSA: [5,6], ARG: [6,6], CHI: [4,4], COL: [4,4], ECU: [4,4],
  URU: [4,4], PAR: [4,4], PER: [4,4],
};

export const continentalPlaces = (code: string) => slots[code]?.reduce((sum, n) => sum + n, 0) ?? 0;
