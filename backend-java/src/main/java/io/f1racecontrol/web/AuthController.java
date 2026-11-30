package io.f1racecontrol.web;

import io.f1racecontrol.dto.ApiDtos.DemoTokenResponse;
import io.f1racecontrol.security.JwtService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final JwtService jwtService;

    public AuthController(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    @PostMapping("/demo-token")
    public DemoTokenResponse issueDemoToken() {
        String user = "race-engineer";
        String role = "ENGINEER";
        return new DemoTokenResponse(
                jwtService.issueDemoToken(user, role),
                user,
                role,
                jwtService.expiresInSeconds()
        );
    }
}
