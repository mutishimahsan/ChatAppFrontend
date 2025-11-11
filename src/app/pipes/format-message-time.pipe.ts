import { Pipe, PipeTransform } from '@angular/core';
import { DatePipe } from '@angular/common';

@Pipe({
  name: 'formatMessageTime',
  standalone: true
})
export class FormatMessageTimePipe implements PipeTransform {

  constructor(private datePipe: DatePipe) {}

  transform(value: Date | string | undefined | null): string {
    if (!value) {
      return '';
    }
  const messageDate = new Date(value);
    const now = new Date();

    // Check if the message was sent today
    if (this.isSameDay(messageDate, now)) {
      return this.datePipe.transform(messageDate, 'h:mm a') || '';
    }

    // Check if the message was sent yesterday
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    if (this.isSameDay(messageDate, yesterday)) {
      return 'Yesterday';
    }

    // For any other day, show the short date
    return this.datePipe.transform(messageDate, 'dd/MM/yy') || '';
  }

  private isSameDay(date1: Date, date2: Date): boolean {
    return date1.getFullYear() === date2.getFullYear() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getDate() === date2.getDate();
  }

}
