import { render, screen } from "@testing-library/react";
import MissionSection from "./MissionSection";

describe("MissionSection", () => {
  it("renders the organization mission statement", () => {
    render(<MissionSection />);

    expect(
      screen.getByRole("heading", { name: /our mission/i }),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /to help people get hired, develop their careers/i,
      ),
    ).toBeInTheDocument();
  });
});
