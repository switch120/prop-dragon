// The project thread can add a recommendation after a successful Godot
// benchmark. The model composer only runs the three reduction reviews.
export function desktopCredits(reviewers=1){
  const chat=2,plan=4,advice=4,review=3;
  // Revisions share the same three-pass limit as initial candidates.
  const reviews=3*reviewers,reviewTotal=reviews*review;
  return {chat,plan,advice,review,reviews,edit:plan+reviewTotal,
    threadOptimize:reviewTotal+advice,modelOptimize:reviewTotal};
}
