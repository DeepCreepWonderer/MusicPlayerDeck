pub const FADE_MS: u64 = 15;
pub const FLUSH_MS: u64 = 30;
pub const IDLE_STOP_MS: u64 = 300;

pub struct Ramp {
    level: f32,
    step: f32,
}

impl Ramp {
    pub fn new(rate: u32, level: f32) -> Self {
        let frames = (rate.max(1) as f32) * (FADE_MS as f32) / 1000.0;
        Ramp { level, step: 1.0 / frames.max(1.0) }
    }

    #[cfg(test)]
    pub fn unity() -> Self {
        Ramp::new(48_000, 1.0)
    }

    pub fn silent(&self, target: f32) -> bool {
        self.level == 0.0 && target == 0.0
    }

    #[cfg(test)]
    pub fn at(&self, target: f32) -> bool {
        self.level == target
    }

    pub fn reset(&mut self, level: f32) {
        self.level = level;
    }

    #[inline]
    pub fn tick(&mut self, target: f32) -> f32 {
        if self.level < target {
            self.level = (self.level + self.step).min(target);
        } else if self.level > target {
            self.level = (self.level - self.step).max(target);
        }
        let l = self.level;
        l * l * (3.0 - 2.0 * l)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unity_is_exact() {
        let mut r = Ramp::new(44_100, 1.0);
        for _ in 0..1000 {
            assert_eq!(r.tick(1.0), 1.0);
        }
    }

    #[test]
    fn ramp_reaches_zero_and_back() {
        let mut r = Ramp::new(48_000, 1.0);
        let n = (48_000 * FADE_MS / 1000) as usize + 2;
        let mut last = 1.0;
        for _ in 0..n {
            let g = r.tick(0.0);
            assert!(g <= last);
            last = g;
        }
        assert!(r.silent(0.0));
        for _ in 0..n {
            r.tick(1.0);
        }
        assert!(r.at(1.0));
    }
}
