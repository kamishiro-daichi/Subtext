export interface TokenFinding {
  category: 'colour' | 'type' | 'spacing' | 'radius';
  property: string;
  value: string;
  line: number;
  inRoot: boolean;
}
export function findings(css: string): TokenFinding[];
