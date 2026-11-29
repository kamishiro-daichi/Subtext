/** Japanese greeting and opener cues for `lineRole` (src/rules/role.ts). */
export const jaRolePatterns = {
  greeting: /^(?:お疲れさま(?:です)?|お疲れ様(?:です)?|お世話になっております|元気(?:？|\?|ですか)|最近どう|おはようございます)/u,
  opener: /(?:ちょっといいですか|今お時間(?:ありますか|よろしいですか)|少しよろしいですか|ちょっと相談(?:が|なんですが))/u,
};
