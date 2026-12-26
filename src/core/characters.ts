// Who speaks. The same character on every device. REQ:FR-51
export const CHARACTERS = ['announcer', 'saloon', 'prospector'] as const;
export type Character = (typeof CHARACTERS)[number];
