import { Injectable } from '@nestjs/common';
import { FileType, TeamFolderRole } from '@prisma/client';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { PermissionService } from '../permissions/permission.service';
import { PrismaService } from '../prisma/prisma.service';

export type SearchFieldCriterion = { key: string; op: 'contains'|'not_contains'|'eq'|'neq'|'before'|'after'|'lt'|'gt'; value: string; join: 'AND'|'OR' };

export type SearchOptions = {
  type?: string; owner?: string; dateField?: 'created'|'modified'; dateFrom?: string; dateTo?: string;
  page?: number; limit?: number; offset?: number; tags?: string[]; customField?: string; fieldCriteria?: SearchFieldCriterion[]; dataTemplateId?: string; sort?: 'relevance'|'updated'|'created'|'name'; folderId?: string;
};

type Hit = { score: number; matchedBy: string[] };

function scoreText(query: string, values: Array<[string, string | null | undefined, number]>): Hit {
  const q = query.toLocaleLowerCase().trim();
  const tokens = q.split(/\s+/).filter((t) => t.length > 0);
  let score = 0;
  const matchedBy: string[] = [];
  for (const [label, value, weight] of values) {
    const text = (value ?? '').toLocaleLowerCase();
    if (!text) continue;
    // Exact match (Zoho-style top rank)
    if (text === q) {
      score += weight * 3;
      matchedBy.push(label);
      continue;
    }
    // Starts-with (filename prefix)
    if (text.startsWith(q)) {
      score += weight * 2.2;
      matchedBy.push(label);
      continue;
    }
    // Full phrase contained
    if (text.includes(q)) {
      score += weight * 1.5;
      matchedBy.push(label);
      continue;
    }
    // Multi-token AND: all tokens present boosts more than OR
    if (tokens.length > 1) {
      const hits = tokens.filter((token) => token.length > 1 && text.includes(token));
      if (hits.length === tokens.length) {
        score += weight * 1.2;
        matchedBy.push(label);
      } else if (hits.length > 0) {
        score += weight * (0.25 * hits.length);
        if (!matchedBy.includes(label)) matchedBy.push(label);
      }
    } else {
      for (const token of tokens) {
        if (token.length > 1 && text.includes(token)) {
          score += weight * 0.35;
          if (!matchedBy.includes(label)) matchedBy.push(label);
        }
      }
    }
  }
  return { score, matchedBy };
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService, private readonly permissions: PermissionService) {}

  async search(user: AccessTokenPayload, query: string, filter: 'all'|'folders'|'files'|'recent' = 'all', options: SearchOptions = {}) {
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 25)));
    const offset = Math.max(0, Math.floor(options.offset ?? (page - 1) * limit));
    const candidateTake = Math.min(500, Math.max(100, (offset + limit) * 4));
    const tagNames = (options.tags ?? []).map((x) => x.trim().toLocaleLowerCase()).filter(Boolean).slice(0, 20);
    const tagWhere = tagNames.length ? { tags: { some: { tag: { name: { in: tagNames } } } } } : {};
    const dateKey = options.dateField === 'created' ? 'createdAt' : 'updatedAt';
    const dateRange = options.dateFrom || options.dateTo ? { [dateKey]: { ...(options.dateFrom ? { gte: new Date(`${options.dateFrom}T00:00:00.000Z`) } : {}), ...(options.dateTo ? { lte: new Date(`${options.dateTo}T23:59:59.999Z`) } : {}) } } : {};
    const typeFilter = options.type && options.type !== 'all' && Object.values(FileType).includes(options.type as FileType) ? { fileType: options.type as FileType } : {};

    const scopedFolderIds = options.folderId
      ? await this.collectFolderTreeIds(user.org_id, options.folderId)
      : null;
    const folderScopeWhere = scopedFolderIds
      ? { id: { in: scopedFolderIds } }
      : {};
    const fileFolderScopeWhere = scopedFolderIds
      ? { folderId: { in: scopedFolderIds } }
      : {};

    // MySQL-safe: avoid Prisma FULLTEXT `search` (requires indexes and throws without them).
    // Use contains + token OR matching; ranking happens in scoreText after fetch.
    const tokens = query.split(/\s+/).filter((t) => t.length > 1).slice(0, 5);
    const nameOr = [
      { name: { contains: query } },
      ...tokens.map((t) => ({ name: { contains: t } })),
    ];
    const fileNameOr = [
      { name: { contains: query } },
      { originalName: { contains: query } },
      { metadata: { title: { contains: query } } },
      { metadata: { description: { contains: query } } },
      { metadata: { contentText: { contains: query } } },
      { metadata: { ocrText: { contains: query } } },
      ...tokens.flatMap((t) => [
        { name: { contains: t } },
        { originalName: { contains: t } },
      ]),
    ];

    const [folders, files] = await Promise.all([
      this.prisma.folder.findMany({
        where: {
          orgId: user.org_id,
          AND: [
            { OR: nameOr },
            // Visible folders: owned, team folders, or personal under user
            { OR: [{ teamFolderId: { not: null } }, { ownerId: user.sub }] },
          ],
          ...folderScopeWhere,
        },
        include: { owner: { select: { id: true, name: true, email: true, avatarUrl: true } }, dataTemplate: { select: { id: true, name: true } }, dataTemplateBindings: { include: { template: { select: { id: true, name: true } } } } },
        orderBy: { updatedAt: 'desc' }, take: candidateTake,
      }),
      this.prisma.file.findMany({
        where: {
          orgId: user.org_id, deletedAt: null, ...typeFilter, ...(options.owner ? { ownerId: options.owner } : {}), ...dateRange, ...tagWhere,
          OR: fileNameOr,
          AND: [{ OR: [{ folder: null }, { folder: { teamFolderId: { not: null } } }, { folder: { ownerId: user.sub } }] }], ...fileFolderScopeWhere,
        },
        include: {
          folder: { select: { id: true, name: true, teamFolderId: true } },
          owner: { select: { id: true, name: true, email: true, avatarUrl: true } },
          metadata: { include: { dataTemplate: { select: { id: true, name: true } } } },
          tags: { include: { tag: { select: { id: true, name: true } } } },
          dataTemplateBindings: { include: { template: { select: { id: true, name: true } } } },
        },
        orderBy: { updatedAt: 'desc' }, take: candidateTake,
      }),
    ]);

    const recentSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    // One batched team-role lookup for every distinct Team Folder in the
    // candidate set (was one sequential query per candidate row), then
    // the same synchronous PermissionService checks as before.
    const teamFolderIds = [...new Set([
      ...folders.map((folder) => folder.teamFolderId),
      ...files.map((file) => file.folder?.teamFolderId ?? null),
    ].filter((id): id is string => Boolean(id)))];
    const teamRoles = new Map<string, TeamFolderRole | null>();
    if (teamFolderIds.length) {
      const memberships = await this.prisma.teamFolderMember.findMany({
        where: { teamFolderId: { in: teamFolderIds }, userId: user.sub },
        select: { teamFolderId: true, role: true },
      });
      for (const membership of memberships) teamRoles.set(membership.teamFolderId, membership.role);
    }
    const canRead = (orgId: string, ownerId: string, teamFolderId: string | null) => {
      if (orgId !== user.org_id) return false;
      if (!teamFolderId) return this.permissions.canRead(user, { orgId, ownerId, teamFolderId: null });
      return this.permissions.canRead(user, {
        orgId, ownerId: teamFolderId, teamFolderId,
        teamFolderRole: teamRoles.get(teamFolderId) ?? null,
      });
    };
    const visibleFolders = folders.filter((folder) => canRead(folder.orgId, folder.ownerId, folder.teamFolderId));
    const visibleFiles = files.filter((file) => canRead(file.orgId, file.ownerId, file.folder?.teamFolderId ?? null));

    const folderHits = visibleFolders.map((folder) => ({ item: folder, ...scoreText(query, [['name', folder.name, 10]]), updatedAt: folder.updatedAt, createdAt: folder.updatedAt }))
      .filter((h) => !options.dataTemplateId || ((h.item as any).dataTemplateBindings || []).some((b: any) => b.templateId === options.dataTemplateId))
      .filter((h) => filter !== 'files' && (filter !== 'recent' || h.updatedAt >= recentSince));
    const fileHits = visibleFiles.map((file) => {
      const metadata = file.metadata;
      const text = scoreText(query, [['name', file.name, 10], ['originalName', file.originalName, 8], ['title', metadata?.title, 7], ['description', metadata?.description, 5], ['content', metadata?.contentText, 4], ['ocr', metadata?.ocrText, 3]]);
      const tagBoost = tagNames.length && file.tags.some((t: any) => tagNames.includes(t.tag.name.toLocaleLowerCase())) ? 4 : 0;
      const bindings = Array.isArray((file as any).dataTemplateBindings) ? (file as any).dataTemplateBindings : [];
      const templateBoost = options.dataTemplateId && bindings.some((b: any) => b.templateId === options.dataTemplateId) ? 8 : 0;
      const fieldBoost = bindings.some((b: any) => this.customFieldMatches(b.customFields, options.customField)) || this.customFieldMatches(metadata?.customFields, options.customField) ? 6 : 0;
      return { item: file, score: text.score + tagBoost + templateBoost + fieldBoost, matchedBy: [...text.matchedBy, ...(tagBoost ? ['tag'] : []), ...(templateBoost ? ['dataTemplate'] : []), ...(fieldBoost ? ['customField'] : [])], updatedAt: file.updatedAt, createdAt: file.createdAt };
    }).filter((h) => !options.dataTemplateId || ((h.item as any).dataTemplateBindings || []).some((b: any) => b.templateId === options.dataTemplateId))
      .filter((h) => filter !== 'folders' && (filter !== 'recent' || h.updatedAt >= recentSince));

    if (options.customField) {
      fileHits.splice(0, fileHits.length, ...fileHits.filter((h) => this.matchesFieldExpression((h.item as any).dataTemplateBindings?.map((b: any) => b.customFields) ?? [h.item.metadata?.customFields], options.customField)));
    }
    if (options.fieldCriteria?.length) {
      fileHits.splice(0, fileHits.length, ...fileHits.filter((h) => this.matchesCriteria((h.item as any).dataTemplateBindings?.map((b: any) => b.customFields) ?? [h.item.metadata?.customFields], options.fieldCriteria!)));
      folderHits.splice(0, folderHits.length, ...folderHits.filter((h) => this.matchesCriteria((h.item as any).dataTemplateBindings?.map((b: any) => b.customFields) ?? [], options.fieldCriteria!)));
    }
    if (options.dataTemplateId) {
      fileHits.splice(0, fileHits.length, ...fileHits.filter((h) => ((h.item as any).dataTemplateBindings || []).some((b: any) => b.templateId === options.dataTemplateId)));
    }
    if (options.customField) {
      const [key] = options.customField.split(':');
      if (key) folderHits.splice(0, folderHits.length, ...folderHits.filter((h) => ((h.item as any).dataTemplateBindings || []).some((b: any) => this.matchesFieldExpression([b.customFields], options.customField))));
    }

    const sort = options.sort ?? 'relevance';
    const sorter = (a: any, b: any) => sort === 'name' ? a.item.name.localeCompare(b.item.name) : sort === 'created' ? b.createdAt.getTime() - a.createdAt.getTime() : sort === 'updated' ? b.updatedAt.getTime() - a.updatedAt.getTime() : b.score - a.score || b.updatedAt.getTime() - a.updatedAt.getTime();
    folderHits.sort(sorter); fileHits.sort(sorter);
    const folderStart = filter === 'files' ? 0 : offset;
    const fileStart = filter === 'folders' ? 0 : offset;
    const resultFolders = folderHits.slice(folderStart, folderStart + limit).map(({ item, score, matchedBy }) => ({ ...item, relevanceScore: Number(score.toFixed(3)), matchedBy }));
    const resultFiles = fileHits.slice(fileStart, fileStart + limit).map(({ item, score, matchedBy }) => {
      // contentText/ocrText are LongText full-document extracts used only
      // for scoring above; shipping them made search payloads megabytes.
      const { contentText: _contentText, ocrText: _ocrText, ...metadata } = item.metadata ?? {};
      return { ...item, metadata: item.metadata ? metadata : item.metadata, tags: item.tags.map((x: any) => x.tag), relevanceScore: Number(score.toFixed(3)), matchedBy };
    });
    return { query, page, limit, total: { folders: folderHits.length, files: fileHits.length }, folders: resultFolders, files: resultFiles };
  }

  private customFieldMatches(value: unknown, expression?: string) {
    if (!expression) return false; const [key, expected] = expression.split(':', 2); if (!key || expected === undefined || !value || typeof value !== 'object') return false;
    return String((value as Record<string, unknown>)[key]) === expected;
  }

  private matchesCriteria(values: unknown[], criteria: SearchFieldCriterion[]) {
    const tests = criteria.map((criterion) => values.some((value) => {
      if (!value || typeof value !== 'object') return false;
      const actual = (value as Record<string, unknown>)[criterion.key];
      if (actual === undefined || actual === null) return false;
      const a = String(actual); const expected = criterion.value;
      if (criterion.op === 'contains') return a.toLocaleLowerCase().includes(expected.toLocaleLowerCase());
      if (criterion.op === 'not_contains') return !a.toLocaleLowerCase().includes(expected.toLocaleLowerCase());
      if (criterion.op === 'neq') return a !== expected;
      if (criterion.op === 'before') return new Date(a).getTime() < new Date(expected).getTime();
      if (criterion.op === 'after') return new Date(a).getTime() > new Date(expected).getTime();
      if (criterion.op === 'lt') return Number(a) < Number(expected);
      if (criterion.op === 'gt') return Number(a) > Number(expected);
      return a === expected;
    }));
    if (!tests.length) return true;
    let result = tests[0];
    for (let i = 1; i < tests.length; i += 1) result = criteria[i].join === 'OR' ? result || tests[i] : result && tests[i];
    return result;
  }

  private matchesFieldExpression(values: unknown[], expression?: string) {
    if (!expression) return true;
    const parts = expression.split(':');
    const key = parts.shift()?.trim(); const op = parts.length > 1 ? parts.shift()?.trim() : 'eq'; const expected = parts.join(':').trim();
    if (!key || !expected) return false;
    return values.some((value) => {
      if (!value || typeof value !== 'object') return false;
      const actual = (value as Record<string, unknown>)[key];
      if (actual === undefined || actual === null) return false;
      const a = String(actual);
      if (op === 'contains') return a.toLocaleLowerCase().includes(expected.toLocaleLowerCase());
      if (op === 'neq') return a !== expected;
      if (op === 'gt' || op === 'above') return Number(actual) > Number(expected);
      if (op === 'lt' || op === 'below') return Number(actual) < Number(expected);
      return a === expected;
    });
  }


  private async collectFolderTreeIds(orgId: string, rootId: string): Promise<string[]> {
    const ids: string[] = [rootId];
    let frontier: string[] = [rootId];
    while (frontier.length > 0 && ids.length < 5000) {
      const children = await this.prisma.folder.findMany({
        where: { orgId, parentId: { in: frontier } },
        select: { id: true },
        take: 2000,
      });
      frontier = [];
      for (const child of children) {
        if (!ids.includes(child.id)) {
          ids.push(child.id);
          frontier.push(child.id);
        }
      }
    }
    return ids;
  }

}
