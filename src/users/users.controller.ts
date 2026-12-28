import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator.js';
import { Role } from '../generated/prisma/enums.js';
import { UsersService } from './users.service.js';

class UpdateRoleDto {
  @IsEnum(Role)
  role!: Role;
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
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
  async setRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateRoleDto,
  ) {
    return { user: await this.users.setRole(id, body.role) };
  }
}
