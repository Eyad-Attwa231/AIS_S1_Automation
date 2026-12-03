import { supabase } from '../lib/supabase';
import type { Department, Employee } from '../types/database';

export interface EmployeeDirectoryEntry {
  employee: Pick<Employee, 'id' | 'profile_id' | 'department_id' | 'job_title' | 'is_active' | 'created_at'>;
  profile: { id: string; full_name: string | null; phone: string | null } | null;
  department: Pick<Department, 'id' | 'name'> | null;
}

export interface EmployeeDirectory {
  employees: EmployeeDirectoryEntry[];
  departments: Array<Pick<Department, 'id' | 'name'>>;
}

type GatewayResult = {
  success?: boolean;
  error?: unknown;
  message?: unknown;
  employees?: unknown;
};

type GatewayEmployee = {
  id: string;
  profile_id: string;
  department_id: string | null;
  job_title?: string | null;
  is_active: boolean;
  created_at?: string;
  profile?: { id: string; full_name?: string | null; phone?: string | null } | null;
  department?: { id: string; name: string } | null;
};

function isGatewayEmployee(value: unknown): value is GatewayEmployee {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== 'string' || !row.id.trim()
    || typeof row.profile_id !== 'string' || !row.profile_id.trim()
    || typeof row.is_active !== 'boolean'
    || (row.department_id !== null && typeof row.department_id !== 'string')
    || (row.job_title !== undefined && row.job_title !== null && typeof row.job_title !== 'string')
    || (row.created_at !== undefined && typeof row.created_at !== 'string')
  ) return false;

  if (row.profile !== undefined && row.profile !== null) {
    if (typeof row.profile !== 'object' || Array.isArray(row.profile)) return false;
    const profile = row.profile as Record<string, unknown>;
    if (typeof profile.id !== 'string' || !profile.id.trim()) return false;
    if (profile.full_name !== undefined && profile.full_name !== null && typeof profile.full_name !== 'string') return false;
    if (profile.phone !== undefined && profile.phone !== null && typeof profile.phone !== 'string') return false;
  }
  if (row.department !== undefined && row.department !== null) {
    if (typeof row.department !== 'object' || Array.isArray(row.department)) return false;
    const department = row.department as Record<string, unknown>;
    if (typeof department.id !== 'string' || typeof department.name !== 'string') return false;
  }
  return true;
}

function getGatewayFailure(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const result = data as GatewayResult;
  if (result.success !== false) return null;
  if (typeof result.error === 'string') return result.error;
  if (typeof result.message === 'string') return result.message;
  return 'The employee operation was rejected by the workflow gateway.';
}

type EmployeeAction = 'list_employees' | 'create_employee' | 'update_employee' | 'set_employee_status';

async function invokeEmployeeAction(action: EmployeeAction, payload: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke('workflow-gateway', {
    body: { action, payload },
  });
  if (error) throw new Error(error.message);
  const failure = getGatewayFailure(data);
  if (failure) throw new Error(failure);
  return data;
}

async function fetchDepartments(): Promise<Array<Pick<Department, 'id' | 'name'>>> {
  const departments: Array<Pick<Department, 'id' | 'name'>> = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('departments')
      .select('id,name')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    departments.push(...page);
    if (page.length < pageSize) return departments;
  }
}

export async function fetchEmployeeDirectory(): Promise<EmployeeDirectory> {
  const [response, departments] = await Promise.all([
    invokeEmployeeAction('list_employees', {}),
    fetchDepartments(),
  ]);

  if (!response || typeof response !== 'object') {
    throw new Error('The employee list response was empty or invalid.');
  }
  const result = response as GatewayResult;
  if (result.success !== true || !Array.isArray(result.employees)) {
    throw new Error('The employee list response did not match the documented gateway contract.');
  }

  const departmentsById = new Map(departments.map((department) => [department.id, department]));
  const employees = (result.employees as unknown[]).map((record) => {
    if (!isGatewayEmployee(record)) {
      throw new Error('The employee list contains a record with invalid required fields.');
    }
    const employee = record;
    if (employee.profile && employee.profile.id !== employee.profile_id) {
      throw new Error('The employee list contains a profile link that does not match profile_id.');
    }

    const profile = employee.profile && typeof employee.profile.id === 'string'
      ? {
          id: employee.profile.id,
          full_name: employee.profile.full_name ?? null,
          phone: employee.profile.phone ?? null,
        }
      : null;
    const department = employee.department_id
      ? employee.department?.id === employee.department_id
        ? { id: employee.department.id, name: employee.department.name }
        : departmentsById.get(employee.department_id) ?? null
      : null;

    return {
      employee: {
        id: employee.id,
        profile_id: employee.profile_id,
        department_id: employee.department_id,
        job_title: employee.job_title ?? undefined,
        is_active: employee.is_active,
        created_at: employee.created_at,
      },
      profile,
      department,
    };
  });

  return { employees, departments };
}

export async function createEmployee(input: {
  email: string;
  password: string;
  full_name: string;
  phone: string | null;
  job_title: string;
  department_id: string | null;
}): Promise<void> {
  const email = input.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid employee email address.');
  }
  if (typeof input.password !== 'string' || input.password.length === 0) {
    throw new Error('An initial password is required.');
  }
  const fullName = requireText(input.full_name, 'Employee name');
  const jobTitle = requireText(input.job_title, 'Job title');
  await invokeEmployeeAction('create_employee', {
    email,
    password: input.password,
    full_name: fullName,
    phone: normalizePhone(input.phone),
    job_title: jobTitle,
    department_id: normalizeOptionalId(input.department_id, 'Department ID'),
  });
}

export async function updateEmployee(input: {
  employee_id: string;
  full_name?: string;
  phone?: string | null;
  job_title?: string;
  department_id?: string | null;
}): Promise<void> {
  requireId(input.employee_id, 'Employee ID');
  const payload: Record<string, unknown> = { employee_id: input.employee_id };
  if ('full_name' in input) payload.full_name = requireText(input.full_name, 'Employee name');
  if ('phone' in input) payload.phone = normalizePhone(input.phone);
  if ('job_title' in input) payload.job_title = requireText(input.job_title, 'Job title');
  if ('department_id' in input) payload.department_id = normalizeOptionalId(input.department_id, 'Department ID');
  if (Object.keys(payload).length === 1) throw new Error('Provide at least one employee field to update.');
  await invokeEmployeeAction('update_employee', payload);
}

export async function setEmployeeStatus(input: {
  employee_id: string;
  is_active: boolean;
}): Promise<void> {
  requireId(input.employee_id, 'Employee ID');
  if (typeof input.is_active !== 'boolean') throw new Error('Employee active status must be true or false.');
  await invokeEmployeeAction('set_employee_status', input);
}

function requireText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  return value.trim();
}

function requireId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  return value.trim();
}

function normalizeOptionalId(value: unknown, label: string): string | null {
  if (value === null || value === '') return null;
  return requireId(value, label);
}

function normalizePhone(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Phone number must be text or empty.');
  return value.trim() || null;
}
