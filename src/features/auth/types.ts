import { PLATFORM_GRADES, EDUCATION_TRACK_OPTIONS } from '@/lib/utils/grades';
import { EGYPTIAN_GOVERNORATES } from '@/lib/utils/governorates';

export { PLATFORM_GRADES, EGYPTIAN_GOVERNORATES };
export const EDUCATION_TYPES = EDUCATION_TRACK_OPTIONS;
export const HIGH_SCHOOL_GRADES = PLATFORM_GRADES;

export interface FullRegisterInput {
  fullName: string;
  phone: string;
  gradeId: 'prep_3' | '1' | '3';
  educationType: 'general' | 'azhar' | 'languages';
  governorate: string;
  area: string;
  gender: 'male' | 'female';
  parentPhone: string;
  password: string;
  confirmPassword: string;
}

export interface LoginInput {
  phone: string;
  password: string;
}
