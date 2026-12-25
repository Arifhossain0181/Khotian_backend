import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { Role } from '../generated/prisma/enums.js';
import { IsEnum } from 'class-validator';

class UpdateRoleDto {
  @IsEnum(Role)
  role!: Role;
}

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles(Role.ADMIN)
  async list() {
    return { users: await this.users.list() };
  }

  @Get('stats')
  @Roles(Role.ADMIN)
  async stats() {
    return this.users.stats();
  }

  @Patch(':id/role')
  @Roles(Role.ADMIN)
  async setRole(@Param('id') id: string, @Body() body: UpdateRoleDto) {
    return { user: await this.users.setRole(id, body.role) };
  }
}
