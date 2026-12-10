import { ApiProperty } from '@nestjs/swagger';

class GoogleAuthenticatedUserDto {
  @ApiProperty({ example: '8f5c93d3-98bf-4a6a-b78d-6d0d10f74cc2' })
  id: string;

  @ApiProperty({ example: 'Joao Vitor' })
  name: string;

  @ApiProperty({ example: 'joaovitor' })
  username: string;

  @ApiProperty({ example: 'joao@gmail.com' })
  email: string;

  @ApiProperty({ example: 'user' })
  role: string;
}

export class ResponseGoogleAuthDto {
  @ApiProperty({ type: () => GoogleAuthenticatedUserDto })
  user: GoogleAuthenticatedUserDto;

  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.access.token',
  })
  accessToken: string;

  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.refresh.token',
  })
  refreshToken: string;

  @ApiProperty({ example: 900 })
  expiresIn: number;

  @ApiProperty({
    example: true,
    description:
      'When true, the user must update their profile (e.g., set a username) before using the app.',
  })
  needsProfileCompletion: boolean;
}
