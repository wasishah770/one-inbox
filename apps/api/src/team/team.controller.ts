import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  AddStaffSchema,
  UpdateStaffSchema,
  type AddStaff,
  type PasswordLink,
  type StaffView,
  type TeamMember,
  type UpdateStaff,
} from '@one-inbox/shared';
import { AdminOnly, CurrentStaff } from '../auth/auth.guard.js';
import { TeamService } from './team.service.js';

@AdminOnly()
@Controller('staff')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(): Promise<TeamMember[]> {
    return this.team.list();
  }

  @Post()
  add(
    @CurrentStaff() admin: StaffView,
    @Body({ schema: AddStaffSchema }) staff: AddStaff,
  ): Promise<PasswordLink> {
    return this.team.add(admin, staff);
  }

  @Patch(':id')
  @HttpCode(204)
  update(
    @CurrentStaff() admin: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: UpdateStaffSchema }) staff: UpdateStaff,
  ): Promise<void> {
    return this.team.update(admin, id, staff);
  }

  @Post(':id/link')
  createLink(
    @CurrentStaff() admin: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PasswordLink> {
    return this.team.createLink(admin, id);
  }
}
