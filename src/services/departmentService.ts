import { supabase } from '../lib/supabase';
import type { Department, Employee, Profile } from '../types/database';

export interface DepartmentDirectoryEntry {
  department: Pick<Department, 'id' | 'name' | 'description'>;
  employees: Array<{ id: Employee['id']; name: Profile['full_name'] | null }>;
}

export class DepartmentHasDependenciesError extends Error {
  constructor(
    readonly employeeCount: number,
    readonly taskCount: number
  ) {
    super('Department has linked employees or tasks.');
    this.name = 'DepartmentHasDependenciesError';
  }
}

type RowsResponse<T> = { data: T[] | null; error: { message: string } | null };

async function readAll<T>(
  buildQuery: (from: number, to: number) => PromiseLike<RowsResponse<T>>
): Promise<T[]> {
  const pageSize = 500;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function fetchDepartmentDirectory(): Promise<DepartmentDirectoryEntry[]> {
  const [departmentRows, employeeRows] = await Promise.all([
    readAll((from, to) => supabase
      .from('departments')
      .select('id,name,description')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)),
    readAll((from, to) => supabase
      .from('employees')
      .select('id,profile_id,department_id')
      .not('department_id', 'is', null)
      .order('id', { ascending: true })
      .range(from, to)),
  ]);

  const profileIds = [...new Set(employeeRows.map((employee) => employee.profile_id))];
  const profileChunks = Array.from(
    { length: Math.ceil(profileIds.length / 500) },
    (_, index) => profileIds.slice(index * 500, (index + 1) * 500)
  );
  const profileRows = (await Promise.all(profileChunks.map((ids) => readAll((from, to) => supabase
    .from('profiles')
    .select('id,full_name')
    .in('id', ids)
    .order('id', { ascending: true })
    .range(from, to))))).flat();

  const profilesById = new Map(profileRows.map((profile) => [profile.id, profile]));
  const employeesByDepartment = new Map<string, DepartmentDirectoryEntry['employees']>();
  for (const employee of employeeRows) {
    const profile = profilesById.get(employee.profile_id);
    if (!profile) {
      throw new Error('Some employee profile records could not be read. Check RLS visibility and linked profile records.');
    }
    const employees = employeesByDepartment.get(employee.department_id!) ?? [];
    employees.push({ id: employee.id, name: profile.full_name ?? null });
    employeesByDepartment.set(employee.department_id!, employees);
  }

  return departmentRows.map((department) => ({
    department,
    employees: employeesByDepartment.get(department.id) ?? [],
  }));
}

export async function saveDepartment(input: {
  id?: string;
  name: string;
  description: string;
}): Promise<void> {
  if (typeof input.name !== 'string' || typeof input.description !== 'string') {
    throw new Error('Department name and description must be text.');
  }
  const values = { name: input.name.trim(), description: input.description.trim() };
  if (!values.name) throw new Error('Department name is required.');

  if (input.id !== undefined) {
    const id = requireDepartmentId(input.id);
    const { data, error } = await supabase
      .from('departments')
      .update(values)
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No department was updated. Check the Admin role and existing RLS policies.');
    return;
  }

  const { error } = await supabase.from('departments').insert(values);
  if (error) throw new Error(error.message);
}

export async function deleteDepartmentSafely(id: string): Promise<void> {
  const departmentId = requireDepartmentId(id);
  const [employees, tasks] = await Promise.all([
    supabase
      .from('employees')
      .select('id', { count: 'exact', head: true })
      .eq('department_id', departmentId),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('department_id', departmentId),
  ]);

  if (employees.error) throw new Error(employees.error.message);
  if (tasks.error) throw new Error(tasks.error.message);
  if (employees.count === null || tasks.count === null) {
    throw new Error('Could not verify whether the department has linked employees and tasks.');
  }
  if (employees.count > 0 || tasks.count > 0) {
    throw new DepartmentHasDependenciesError(employees.count, tasks.count);
  }

  const { data, error } = await supabase
    .from('departments')
    .delete()
    .eq('id', departmentId)
    .select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1 || data[0].id !== departmentId) {
    throw new Error('The database did not confirm that exactly one department was deleted.');
  }
}

function requireDepartmentId(id: string): string {
  if (typeof id !== 'string' || !id.trim()) throw new Error('Department ID is required.');
  return id.trim();
}
