import { z } from 'zod';

import { emailAddress, orEmpty, personName, phoneNumber } from '@/lib/schemas';
import type { SupportConversation } from '@/types/api';

export type InquiryTopic = NonNullable<SupportConversation['topic']>;

/** What a Contact page enquiry is about, in the order the form offers them. */
export const INQUIRY_TOPICS: Array<{ value: InquiryTopic; label: string }> = [
  { value: 'appointment', label: 'Doctor appointment' },
  { value: 'lab_test', label: 'Lab test / home collection' },
  { value: 'membership', label: 'Health membership' },
  { value: 'general', label: 'General enquiry' },
];

export const topicLabel = (topic: InquiryTopic) =>
  INQUIRY_TOPICS.find((t) => t.value === topic)?.label ?? topic;

const topicValues = INQUIRY_TOPICS.map((t) => t.value) as [InquiryTopic, ...InquiryTopic[]];

/** A guest writing to support (chat or Contact page form): who they are and their question. */
export const guestSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').pipe(personName),
  phone: phoneNumber,
  email: orEmpty(emailAddress),
  message: z.string().trim().min(1, 'Type your question').max(2000),
});
export type GuestValues = z.infer<typeof guestSchema>;

/** Signed-in patients are already known: only their question is checked. */
export const patientSchema = guestSchema.extend({ name: z.string(), phone: z.string(), email: z.string() });

/** The Contact page form also asks what the enquiry is about. */
const topicField = z.enum(topicValues, { error: 'Choose what your enquiry is about' });
export const guestContactSchema = guestSchema.extend({ topic: topicField });
export const patientContactSchema = patientSchema.extend({ topic: topicField });
export type ContactValues = z.infer<typeof guestContactSchema>;
