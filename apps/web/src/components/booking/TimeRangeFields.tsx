"use client";

import { CalendarDays, Clock3 } from "lucide-react";

export type TimeRangeOption = { value: string; label: string };

type Props = {
  dateValue: string;
  minDate: string;
  onDateChange: (value: string) => void;
  startValue: string;
  startOptions: TimeRangeOption[];
  onStartChange: (value: string) => void;
  endValue: string;
  endOptions: TimeRangeOption[];
  onEndChange: (value: string) => void;
  loading?: boolean;
  dateInvalid?: boolean;
  describedBy?: string;
  testId?: string;
};

const FIELD =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-950 disabled:bg-slate-100 disabled:text-slate-400";

/**
 * Date, start, and end: the one time-range picker for every booking type
 * (desks and the meeting room), so both read the same way.
 */
export function TimeRangeFields({
  dateValue,
  minDate,
  onDateChange,
  startValue,
  startOptions,
  onStartChange,
  endValue,
  endOptions,
  onEndChange,
  loading = false,
  dateInvalid = false,
  describedBy,
  testId,
}: Props) {
  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-3" data-testid={testId}>
      <label className="text-sm font-medium text-slate-800">
        <span className="mb-2 flex items-center gap-2"><CalendarDays className="h-4 w-4" aria-hidden="true" /> Date</span>
        <input
          type="date"
          min={minDate}
          value={dateValue}
          aria-describedby={describedBy}
          aria-invalid={dateInvalid || undefined}
          onChange={(event) => onDateChange(event.target.value)}
          className={FIELD}
        />
      </label>

      <label className="text-sm font-medium text-slate-800">
        <span className="mb-2 flex items-center gap-2"><Clock3 className="h-4 w-4" aria-hidden="true" /> Start</span>
        <select
          value={startValue}
          onChange={(event) => onStartChange(event.target.value)}
          disabled={loading || startOptions.length === 0}
          className={FIELD}
        >
          {startOptions.length === 0 ? <option value="">No start times</option> : null}
          {startOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>

      <label className="text-sm font-medium text-slate-800">
        <span className="mb-2 flex items-center gap-2"><Clock3 className="h-4 w-4" aria-hidden="true" /> End</span>
        <select
          value={endValue}
          onChange={(event) => onEndChange(event.target.value)}
          disabled={loading || endOptions.length === 0}
          className={FIELD}
        >
          {endOptions.length === 0 ? <option value="">No end times</option> : null}
          {endOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </div>
  );
}
