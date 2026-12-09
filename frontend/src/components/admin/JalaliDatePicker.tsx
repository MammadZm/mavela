'use client';

import React from 'react';
import DatePicker, { DateObject } from 'react-multi-date-picker';
import TimePicker from 'react-multi-date-picker/plugins/time_picker';

import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import gregorian from 'react-date-object/calendars/gregorian';
import gregorian_en from 'react-date-object/locales/gregorian_en';

interface JalaliDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  withTime?: boolean;
}

export default function JalaliDatePicker({
  value,
  onChange,
  className,
  placeholder = 'انتخاب تاریخ شمسی',
  disabled = false,
  withTime = false,
}: JalaliDatePickerProps) {
  const pickerValue = value
    ? new DateObject({
        date: value,
        calendar: gregorian,
        locale: gregorian_en,
      }).convert(persian, persian_fa)
    : null;

  return (
    <DatePicker
      value={pickerValue}
      onChange={(date) => {
        if (!date || Array.isArray(date)) {
          onChange('');
          return;
        }

        const gregorianDate = date.convert(gregorian, gregorian_en);

        onChange(
          gregorianDate.format(
            withTime ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DD'
          )
        );
      }}
      calendar={persian}
      locale={persian_fa}
      format={withTime ? 'YYYY/MM/DD HH:mm' : 'YYYY/MM/DD'}
      calendarPosition="bottom-right"
      inputClass={className}
      placeholder={placeholder}
      disabled={disabled}
      editable={false}
      hideOnScroll
      plugins={withTime ? [<TimePicker key="time-picker" position="bottom" hideSeconds />] : []}
      zIndex={80}
    />
  );
}
