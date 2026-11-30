/** Multiple-choice options with optional feedback (correct index shown after checking). */
export default function ChoiceList({ options, value, onChange, correct, disabled, testid = 'choice' }) {
  const checked = correct !== undefined && correct !== null;
  return (
    <div className="options">
      {options.map((o, i) => {
        let cls = 'option';
        if (value === i) cls += ' selected';
        if (checked && i === correct) cls += ' correct';
        if (checked && value === i && i !== correct) cls += ' wrong';
        return (
          <button key={i} type="button" className={cls} disabled={disabled || checked} onClick={() => onChange(i)} dir="auto" data-testid={testid}>
            <span className="opt-key">{String.fromCharCode(65 + i)}</span><span>{o}</span>
          </button>
        );
      })}
    </div>
  );
}
