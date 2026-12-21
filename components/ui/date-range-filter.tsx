"use client";

import React, { useState, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  ChevronDown,
  X,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export type DateRangeFilterProps = {
  onDateRangeChange?: (
    start: Date | null,
    end: Date | null,
    startStr?: string,
    endStr?: string,
  ) => void;
  title?: string;
  placeholder?: string;
  maxDays?: number;
  defaultStartDate?: Date | string | null;
  defaultEndDate?: Date | string | null;
  showTime?: boolean;
  allowFutureDates?: boolean;
  className?: string;
  align?: "start" | "center" | "end";
  disabled?: boolean;
};

export const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const parseLocalDate = (
  val: string | Date | null | undefined,
): Date | null => {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const d = new Date(val);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const [, year, month, day] = match;
      return new Date(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0);
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      parsed.setHours(0, 0, 0, 0);
      return parsed;
    }
  }
  return null;
};

const formatTo12Hr = (time24: string): string => {
  if (!time24) return "";
  const [hours, minutes] = time24.split(":").map(Number);
  const ampm = hours >= 12 ? "PM" : "AM";
  const hours12 = hours % 12 || 12;
  return `${hours12}:${(minutes || 0).toString().padStart(2, "0")} ${ampm}`;
};

const SelectorDropdown = ({
  show,
  items,
  onSelect,
  current,
}: {
  show: boolean;
  items: (string | number)[];
  onSelect: (item: number) => void;
  current: number;
}) =>
  show && (
    <div className="absolute top-full left-0 mt-1.5 bg-popover border border-border rounded-xl shadow-xl z-50 w-full min-w-27.5 overflow-hidden animate-in fade-in-0 zoom-in-95">
      <ScrollArea className="h-48">
        <div className="p-1 space-y-0.5">
          {items.map((item, index) => (
            <Button
              key={typeof item === "string" ? item : String(item)}
              variant="ghost"
              size="sm"
              className={cn(
                "w-full justify-start font-medium h-7 px-2.5 text-xs rounded-lg transition-colors",
                (
                  typeof item === "string"
                    ? index === current
                    : item === current
                )
                  ? "bg-primary text-primary-foreground font-semibold hover:bg-primary/90 hover:text-primary-foreground"
                  : "text-foreground hover:bg-muted",
              )}
              onClick={() =>
                onSelect(typeof item === "string" ? index : (item as number))
              }
            >
              {typeof item === "string" ? item : String(item)}
            </Button>
          ))}
        </div>
      </ScrollArea>
    </div>
  );

export const DateRangeFilter: React.FC<DateRangeFilterProps> = ({
  onDateRangeChange,
  title,
  placeholder = "Select Date Range",
  maxDays,
  defaultStartDate,
  defaultEndDate,
  showTime = false,
  allowFutureDates = true,
  className,
  align = "start",
  disabled = false,
}) => {
  const displayTitle = title || placeholder;

  const initialStart = useMemo(
    () => parseLocalDate(defaultStartDate),
    [defaultStartDate],
  );
  const initialEnd = useMemo(
    () => parseLocalDate(defaultEndDate),
    [defaultEndDate],
  );

  const [currentMonth, setCurrentMonth] = useState<Date>(
    initialStart || new Date(),
  );
  const [selectedStartDate, setSelectedStartDate] = useState<Date | null>(
    initialStart,
  );
  const [selectedEndDate, setSelectedEndDate] = useState<Date | null>(
    initialEnd,
  );
  const [startTime, setStartTime] = useState<string>("00:00");
  const [endTime, setEndTime] = useState<string>("23:59");
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [showYearSelector, setShowYearSelector] = useState<boolean>(false);
  const [showMonthSelector, setShowMonthSelector] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [prevDefaultStart, setPrevDefaultStart] = useState(defaultStartDate);
  const [prevDefaultEnd, setPrevDefaultEnd] = useState(defaultEndDate);

  if (
    defaultStartDate !== prevDefaultStart ||
    defaultEndDate !== prevDefaultEnd
  ) {
    setPrevDefaultStart(defaultStartDate);
    setPrevDefaultEnd(defaultEndDate);

    const parsedStart = parseLocalDate(defaultStartDate);
    const parsedEnd = parseLocalDate(defaultEndDate);

    setSelectedStartDate(parsedStart);
    setSelectedEndDate(parsedEnd);

    if (parsedStart) {
      setCurrentMonth(
        new Date(parsedStart.getFullYear(), parsedStart.getMonth(), 1),
      );
    }
  }

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 41 }, (_, i) => currentYear - 20 + i);

  const getDaysBetween = (date1: Date, date2: Date): number => {
    const utc1 = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
    const utc2 = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
    const diffTime = Math.abs(utc2 - utc1);
    return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  };

  const isDateDisabled = (date: Date): boolean => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const checkDate = new Date(date);
    checkDate.setHours(0, 0, 0, 0);

    if (!allowFutureDates && checkDate > today) {
      return true;
    }

    if (maxDays && selectedStartDate && !selectedEndDate) {
      const daysDiff = getDaysBetween(selectedStartDate, checkDate);
      if (daysDiff > maxDays) return true;
    }

    return false;
  };

  const getDaysInMonth = (date: Date): Date[] => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const days: Date[] = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      days.unshift(new Date(year, month, -i));
    }
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(new Date(year, month, i));
    }
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= remainingDays; i++) {
      days.push(new Date(year, month + 1, i));
    }

    return days;
  };

  const formatDateDisplay = (date: Date, timeOverride?: string): string => {
    const day = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year = date.getFullYear();
    const dateStr = `${day}/${month}/${year}`;

    if (showTime) {
      const timeStr24 =
        timeOverride ||
        `${date.getHours().toString().padStart(2, "0")}:${date
          .getMinutes()
          .toString()
          .padStart(2, "0")}`;
      return `${dateStr} ${formatTo12Hr(timeStr24)}`;
    }

    return dateStr;
  };

  const handleDateClick = (clickedDate: Date) => {
    const normalized = new Date(
      clickedDate.getFullYear(),
      clickedDate.getMonth(),
      clickedDate.getDate(),
      0, 0, 0, 0,
    );

    if (isDateDisabled(normalized)) return;

    if (!selectedStartDate || (selectedStartDate && selectedEndDate)) {
      setSelectedStartDate(normalized);
      setSelectedEndDate(null);
    } else {
      if (normalized < selectedStartDate) {
        setSelectedStartDate(normalized);
        setSelectedEndDate(selectedStartDate);
      } else {
        if (maxDays && getDaysBetween(selectedStartDate, normalized) > maxDays) {
          const maxEnd = new Date(selectedStartDate);
          maxEnd.setDate(selectedStartDate.getDate() + maxDays - 1);
          setSelectedEndDate(maxEnd);
        } else {
          setSelectedEndDate(normalized);
        }
      }
    }
  };

  const isDateInRange = (date: Date): boolean => {
    if (!selectedStartDate || !selectedEndDate) return false;
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const start = new Date(selectedStartDate.getFullYear(), selectedStartDate.getMonth(), selectedStartDate.getDate()).getTime();
    const end = new Date(selectedEndDate.getFullYear(), selectedEndDate.getMonth(), selectedEndDate.getDate()).getTime();
    return d >= start && d <= end;
  };

  const isDateSelected = (date: Date): boolean => {
    const dStr = formatLocalDate(date);
    const startStr = selectedStartDate ? formatLocalDate(selectedStartDate) : "";
    const endStr = selectedEndDate ? formatLocalDate(selectedEndDate) : "";
    return dStr === startStr || dStr === endStr;
  };

  const isRangeStart = (date: Date): boolean => {
    if (!selectedStartDate) return false;
    return formatLocalDate(date) === formatLocalDate(selectedStartDate);
  };

  const isRangeEnd = (date: Date): boolean => {
    if (!selectedEndDate) return false;
    return formatLocalDate(date) === formatLocalDate(selectedEndDate);
  };

  const isToday = (date: Date): boolean => {
    const today = new Date();
    return (
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear()
    );
  };

  const handleApply = () => {
    let start = selectedStartDate ? new Date(selectedStartDate) : null;
    let end = selectedEndDate ? new Date(selectedEndDate) : null;

    if (start && !end) {
      end = new Date(start);
    } else if (end && !start) {
      start = new Date(end);
    }

    if (start) {
      if (showTime) {
        const [hours, minutes] = startTime.split(":").map(Number);
        start.setHours(hours || 0, minutes || 0, 0, 0);
      } else {
        start.setHours(0, 0, 0, 0);
      }
    }

    if (end) {
      if (showTime) {
        const [hours, minutes] = endTime.split(":").map(Number);
        end.setHours(hours || 23, minutes || 59, 59, 999);
      } else {
        end.setHours(23, 59, 59, 999);
      }
    }

    if (start && end && start > end) {
      setError("Start date/time must be before end date/time");
      return;
    }

    setError(null);
    const startStr = start ? formatLocalDate(start) : undefined;
    const endStr = end ? formatLocalDate(end) : undefined;
    onDateRangeChange?.(start, end, startStr, endStr);
    setIsOpen(false);
  };

  const handleClear = () => {
    setSelectedStartDate(null);
    setSelectedEndDate(null);
    setStartTime("00:00");
    setEndTime("23:59");
    setError(null);
    onDateRangeChange?.(null, null, undefined, undefined);
    setIsOpen(false);
  };

  const handleDirectClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleClear();
  };

  const handleYearChange = (year: number) => {
    setCurrentMonth(new Date(year, currentMonth.getMonth(), 1));
    setShowYearSelector(false);
  };

  const handleMonthChange = (monthIndex: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), monthIndex, 1));
    setShowMonthSelector(false);
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const currentDay = today.getDay();
  const daysToMonday = currentDay === 0 ? -6 : 1 - currentDay;
  const thisWeekStart = new Date(today);
  thisWeekStart.setDate(today.getDate() + daysToMonday);

  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(thisWeekStart.getDate() - 7);
  const lastWeekEnd = new Date(lastWeekStart);
  lastWeekEnd.setDate(lastWeekStart.getDate() + 6);

  const thisMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0);

  const next7DaysEnd = new Date(today);
  next7DaysEnd.setDate(today.getDate() + 6);

  const next30DaysEnd = new Date(today);
  next30DaysEnd.setDate(today.getDate() + 29);

  const createPreset = (
    label: string,
    startDate: Date,
    endDate: Date = startDate,
    visible = true,
  ) => {
    const daysDiff = getDaysBetween(startDate, endDate);
    const isDisabled = Boolean(maxDays && daysDiff > maxDays);

    return {
      label,
      visible,
      disabled: isDisabled,
      action: () => {
        if (isDisabled) return;
        setSelectedStartDate(new Date(startDate));
        setSelectedEndDate(new Date(endDate));
        setCurrentMonth(
          new Date(startDate.getFullYear(), startDate.getMonth(), 1),
        );
      },
    };
  };

  const allPresets = [
    createPreset("Today", today, today),
    createPreset("Yesterday", yesterday, yesterday),
    createPreset(
      "This Week",
      thisWeekStart,
      allowFutureDates
        ? new Date(thisWeekStart.getTime() + 6 * 86400000)
        : today,
    ),
    createPreset("Last Week", lastWeekStart, lastWeekEnd),
    createPreset(
      "This Month",
      thisMonthStart,
      allowFutureDates
        ? new Date(today.getFullYear(), today.getMonth() + 1, 0)
        : today,
    ),
    createPreset("Last Month", lastMonthStart, lastMonthEnd),
    createPreset("Next 7 Days", today, next7DaysEnd, allowFutureDates),
    createPreset("Next 30 Days", today, next30DaysEnd, allowFutureDates),
    {
      label: "Custom Range",
      visible: true,
      disabled: false,
      action: () => {
        setSelectedStartDate(null);
        setSelectedEndDate(null);
      },
    },
  ];

  const presets = allPresets.filter((p) => p.visible);

  const isPresetActive = (label: string): boolean => {
    if (!selectedStartDate || !selectedEndDate) return false;
    const startStr = formatLocalDate(selectedStartDate);
    const endStr = formatLocalDate(selectedEndDate);

    switch (label) {
      case "Today":
        return startStr === formatLocalDate(today) && endStr === formatLocalDate(today);
      case "Yesterday":
        return startStr === formatLocalDate(yesterday) && endStr === formatLocalDate(yesterday);
      case "This Week": {
        const expectedEnd = allowFutureDates
          ? new Date(thisWeekStart.getTime() + 6 * 86400000)
          : today;
        return startStr === formatLocalDate(thisWeekStart) && endStr === formatLocalDate(expectedEnd);
      }
      case "Last Week":
        return startStr === formatLocalDate(lastWeekStart) && endStr === formatLocalDate(lastWeekEnd);
      case "This Month": {
        const expectedEnd = allowFutureDates
          ? new Date(today.getFullYear(), today.getMonth() + 1, 0)
          : today;
        return startStr === formatLocalDate(thisMonthStart) && endStr === formatLocalDate(expectedEnd);
      }
      case "Last Month":
        return startStr === formatLocalDate(lastMonthStart) && endStr === formatLocalDate(lastMonthEnd);
      case "Next 7 Days":
        return startStr === formatLocalDate(today) && endStr === formatLocalDate(next7DaysEnd);
      case "Next 30 Days":
        return startStr === formatLocalDate(today) && endStr === formatLocalDate(next30DaysEnd);
      default:
        return false;
    }
  };

  const hasActiveSelection = Boolean(selectedStartDate || selectedEndDate);

  const rangeDaysCount = useMemo(() => {
    if (selectedStartDate && selectedEndDate) {
      return getDaysBetween(selectedStartDate, selectedEndDate);
    }
    if (selectedStartDate) return 1;
    return 0;
  }, [selectedStartDate, selectedEndDate]);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            disabled={disabled}
            className={cn(
              "group relative flex items-center justify-between text-left font-normal cursor-pointer w-full h-9 px-3 text-xs rounded-lg border border-input/80 bg-background hover:bg-muted/40 text-foreground transition-all shadow-xs",
              className,
            )}
          >
            <div className="flex items-center gap-2 truncate pr-2">
              <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
              <span className="truncate font-medium">
                {selectedStartDate && selectedEndDate
                  ? selectedStartDate.toDateString() === selectedEndDate.toDateString()
                    ? formatDateDisplay(selectedStartDate, startTime)
                    : `${formatDateDisplay(selectedStartDate, startTime)} - ${formatDateDisplay(
                        selectedEndDate,
                        endTime,
                      )}`
                  : selectedStartDate
                    ? `${formatDateDisplay(selectedStartDate, startTime)} - ...`
                    : displayTitle}
              </span>
            </div>

            {hasActiveSelection ? (
              <span
                role="button"
                tabIndex={0}
                onClick={handleDirectClear}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleClear();
                  }
                }}
                title="Clear date range"
                className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground shrink-0 transition-colors cursor-pointer"
              >
                <X className="size-3.5" />
              </span>
            ) : (
              <ChevronDown className="size-3.5 text-muted-foreground shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
            )}
          </Button>
        }
      />

      <PopoverContent
        className="w-auto p-0 z-9999 rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden"
        align={align}
        sideOffset={6}
      >
        <div className="flex flex-col sm:flex-row divide-y sm:divide-y-0 sm:divide-x divide-border">
          <div className="p-3 w-full sm:w-36 bg-muted/20 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 pb-1">
                Quick Select
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-1 gap-1">
                {presets.map((preset) => {
                  const active = isPresetActive(preset.label);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={preset.disabled}
                      onClick={preset.action}
                      className={cn(
                        "w-full text-left h-7 px-2.5 text-xs rounded-lg font-medium transition-all cursor-pointer flex items-center justify-between",
                        active
                          ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/70",
                        preset.disabled && "opacity-40 cursor-not-allowed pointer-events-none",
                      )}
                    >
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {maxDays && (
              <div className="mt-3 p-2 text-[10px] text-muted-foreground bg-muted/40 border border-border/60 rounded-lg text-center">
                Max {maxDays} days allowed
              </div>
            )}
          </div>

          <div className="p-4 bg-card">
            <div className="flex items-center justify-between mb-3.5">
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                onClick={() =>
                  setCurrentMonth(
                    new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1),
                  )
                }
              >
                <ChevronLeft className="size-4" />
              </Button>

              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="font-bold text-xs h-7 px-2.5 rounded-lg text-foreground hover:bg-muted cursor-pointer"
                    onClick={() => setShowMonthSelector(!showMonthSelector)}
                  >
                    {months[currentMonth.getMonth()]}
                    <ChevronDown className="ml-1 size-3 text-muted-foreground" />
                  </Button>
                  <SelectorDropdown
                    show={showMonthSelector}
                    items={months}
                    onSelect={handleMonthChange}
                    current={currentMonth.getMonth()}
                  />
                </div>

                <div className="relative">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="font-bold text-xs h-7 px-2.5 rounded-lg text-foreground hover:bg-muted cursor-pointer"
                    onClick={() => setShowYearSelector(!showYearSelector)}
                  >
                    {currentMonth.getFullYear()}
                    <ChevronDown className="ml-1 size-3 text-muted-foreground" />
                  </Button>
                  <SelectorDropdown
                    show={showYearSelector}
                    items={years}
                    onSelect={handleYearChange}
                    current={currentMonth.getFullYear()}
                  />
                </div>
              </div>

              <Button
                variant="ghost"
                size="icon-sm"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                onClick={() =>
                  setCurrentMonth(
                    new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1),
                  )
                }
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1.5">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
                <div
                  key={day}
                  className="text-center text-[10px] font-bold text-muted-foreground/80 py-0.5 select-none"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-1 gap-x-0.5">
              {getDaysInMonth(currentMonth).map((date, index) => {
                const isCurrentMonth = date.getMonth() === currentMonth.getMonth();
                const isSelected = isDateSelected(date);
                const isStart = isRangeStart(date);
                const isEnd = isRangeEnd(date);
                const inRange = isDateInRange(date);
                const disabledDate = isDateDisabled(date);
                const todayDate = isToday(date);

                return (
                  <div
                    key={index}
                    className={cn(
                      "relative h-7 flex items-center justify-center",
                      inRange && "bg-accent/70 first:rounded-l-lg last:rounded-r-lg",
                      isStart && "rounded-l-lg bg-accent/70",
                      isEnd && "rounded-r-lg bg-accent/70",
                    )}
                  >
                    <button
                      type="button"
                      disabled={disabledDate}
                      onClick={() => handleDateClick(date)}
                      className={cn(
                        "size-7 text-xs font-normal cursor-pointer relative transition-all rounded-lg flex items-center justify-center select-none",
                        !isCurrentMonth && "text-muted-foreground/40",
                        isCurrentMonth && "text-foreground",
                        inRange && !isSelected && "text-accent-foreground font-medium",
                        todayDate && !isSelected && "ring-1 ring-primary/40 font-bold text-primary",
                        isSelected &&
                          "bg-primary text-primary-foreground font-bold shadow-xs hover:bg-primary/90 hover:text-primary-foreground z-10",
                        !isSelected && !disabledDate && "hover:bg-muted",
                        disabledDate && "opacity-25 cursor-not-allowed pointer-events-none",
                      )}
                    >
                      {date.getDate()}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {showTime && (
          <div className="flex items-center gap-4 px-4 py-3 border-t border-border bg-muted/10">
            <div className="flex flex-col gap-1 flex-1">
              <Label
                htmlFor="start-time"
                className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"
              >
                <Clock className="size-3 text-muted-foreground" />
                Start Time ({formatTo12Hr(startTime)})
              </Label>
              <Input
                id="start-time"
                type="time"
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  setError(null);
                }}
                className="h-8 text-xs bg-background"
              />
            </div>
            <div className="flex flex-col gap-1 flex-1">
              <Label
                htmlFor="end-time"
                className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"
              >
                <Clock className="size-3 text-muted-foreground" />
                End Time ({formatTo12Hr(endTime)})
              </Label>
              <Input
                id="end-time"
                type="time"
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  setError(null);
                }}
                className="h-8 text-xs bg-background"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="px-4 py-2 text-xs text-destructive bg-destructive/10 border-t border-destructive/20 font-medium">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between p-3 border-t border-border bg-muted/20">
          <div className="text-xs text-muted-foreground truncate max-w-42.5">
            {rangeDaysCount > 0 ? (
              <span className="font-medium text-foreground">
                {rangeDaysCount} {rangeDaysCount === 1 ? "day" : "days"} selected
              </span>
            ) : (
              <span>No date selected</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
              onClick={handleClear}
            >
              Clear
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-7 cursor-pointer"
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="text-xs h-7 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 font-semibold shadow-xs"
              onClick={handleApply}
            >
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default DateRangeFilter;
